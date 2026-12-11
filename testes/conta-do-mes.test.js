/* Conta do mês da aba Pagamentos (11/12/2026): previsto = entrou + falta entrar, por paciente na agenda,
   pelo saldo. Quem vem de 15 em 15 dias e paga o mensal por quatro sessões só entra no mês em que o
   crédito acaba. Cadernos inventados de dados-de-teste.js, relógio parado em 07/10/2026 12h. */
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const servidor = require("./servidor.js");
const D = require("./dados-de-teste.js");

let srv, nav;
before(async () => { srv = await servidor.iniciar(); nav = await chromium.launch(); });
after(async () => { if (nav) await nav.close(); if (srv) srv.fechar(); });

/* Quinzenal Ímpar (quarta 10h, semanas de 05/10) passa a pagar o mensal de R$ 800 (R$ 200 a sessão).
   Pagou R$ 800 em 30/09, com uma sessão nesse dia: sobram R$ 600 de crédito antes de 07/10. */
function caderno(){
  const c = JSON.parse(JSON.stringify(D.clinica));
  const pD = c.pacientes.find(p => p.id === "pD");
  pD.cobranca = "mensal"; pD.valor = 800;
  pD.ciclos = [{ inicio:"2026-09-01", cobranca:"mensal", valor:800 }];
  pD.historico = { ate:"2026-09-30", sessoes:[{ data:"2026-09-30", n:1, situacao:"realizada" }] };
  c.pagamentos.push({ id:"gq", pacienteId:"pD", nomePlanilha:"", data:"2026-09-30", valor:800, meio:"pix", obs:"", receita:"Prática Clínica." });
  return c;
}
async function abrir(){
  const ctx = await nav.newContext({ viewport:{ width:375, height:844 }, isMobile:true, hasTouch:true, locale:"pt-BR", timezoneId:"America/Sao_Paulo" });
  const p = await ctx.newPage();
  await p.clock.install({ time: new Date("2026-10-07T12:00:00-03:00") });
  await ctx.addInitScript(k => {
    if (localStorage.getItem("teste-semeado")) return;
    localStorage.setItem("controle-unico-clinica-cache", k);
    localStorage.setItem("teste-semeado", "1");
  }, JSON.stringify(caderno()));
  const erros = [];
  p.on("pageerror", e => erros.push(e.message));
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, r => r.abort());
  await p.goto(srv.url + "clinica.html");
  await p.waitForTimeout(600);
  return { ctx, p, erros };
}

test("Conta do mês: quinzenal no mensal só entra quando o crédito acaba", async () => {
  const { ctx, p, erros } = await abrir();
  const r = await p.evaluate(() => {
    const pD = acharPaciente("pD");
    const doMes = m => { const c = contaDoMes(new Date(2026, m, 1)); const l = c.lista.find(x => x.p === pD); return l ? l.valor : 0; };
    return { out:doMes(9), nov:doMes(10), dez:doMes(11) };
  });
  assert.deepEqual(r, { out:0, nov:800, dez:0 });
  assert.deepEqual(erros, []);
  await ctx.close();
});

test("Conta do mês: previsto = entrou + falta, e o mês passado fica fechado", async () => {
  const { ctx, p, erros } = await abrir();
  const r = await p.evaluate(() => {
    mesPag = new Date(2026, 9, 1); renderTudo();
    const n = id => document.getElementById(id).textContent;
    const out = contaDoMes(new Date(2026, 9, 1)), set = contaDoMes(new Date(2026, 8, 1));
    return { soma: Math.abs(out.previsto - out.recebido - out.falta) < 0.01, tela: n("pg-previsto") === moeda(out.previsto) && n("pg-falta") === moeda(out.falta),
             itens: document.querySelectorAll("#pg-falta-lista li").length === out.lista.length,
             setFechado: set.passado && set.previsto === set.recebido && set.falta === 0 };
  });
  assert.deepEqual(r, { soma:true, tela:true, itens:true, setFechado:true });
  assert.deepEqual(erros, []);
  await ctx.close();
});
