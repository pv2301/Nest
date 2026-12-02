/* A lista de escolha cabe na tela, em qualquer tela.

   O que esta suíte trava: ao abrir um campo com lista, **nada do painel fica abaixo da
   dobra** — nem o rodapé "+ Não está na lista", nem o botão Pronto.

   Ficavam. O limite de altura morava em `.cl-ops`, a área das opções, e o painel inteiro
   é busca + opções + rodapé + Pronto: ninguém limitava a soma. Pior, o limite era `46vh`
   — proporção da TELA, não do espaço abaixo do campo —, então o mesmo aparelho cortava
   ou não conforme a barra de endereço do navegador estivesse à vista. E a rolagem de
   abertura mirava as opções, encostando a base DELAS no limite e deixando os dois botões
   logo abaixo, sempre fora.

   A regra agora é uma conta, não uma tabela de aparelhos:

     disponível = base da área útil − topo do painel − folga
     altura do painel = min(disponível, 70dvh)

   A matriz abaixo não é a regra; ela só prova que a conta se sustenta nas pontas. As
   telas curtas são o caso mais importante e o menos óbvio: a busca recebe foco ao abrir
   a lista, então no celular o teclado sobe junto e come metade da tela. É nesse estado
   que a lista é usada de verdade.

   Precisa de um servidor local novo. `npm run test:navegador` cuida disso. */

import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');

const BASE = process.env.BASE_TESTE || 'http://localhost:8222/';
let f = []; const ok = (n,c,x) => { if(c) console.log('  OK '+n);
  else { f.push(n); console.log('  XX '+n+(x?'\n       '+x:'')); } };

/* Cada linha é uma condição medida à mão antes de existir conserto. */
const TELAS = [
  ['Android pequeno',            360,  640],
  ['S25 Ultra, zoom grande',     384,  800],
  ['S25 Ultra, barra do Chrome', 412,  860],
  ['S25 Ultra com TECLADO',      412,  480],
  ['iPhone SE',                  375,  667],
  ['iPhone 15 PM com teclado',   430,  500],
  ['Celular em paisagem',        844,  390],
  ['iPad em retrato',            820, 1180],
  ['iPad em paisagem',          1133,  744],
  ['iPad paisagem com teclado', 1133,  420]
];

/* Duas linhas de opção: abaixo disso a lista vira fresta e não serve para escolher. */
const PISO = 100;

const medir = p => p.evaluate(() => {
  const painel = document.querySelector('.cl-lista');
  if(!painel) return { semPainel: true };
  const vv = window.visualViewport;
  const baseVisivel = vv ? vv.height + vv.offsetTop : window.innerHeight;
  const abas = document.querySelector('.tabbar');
  const limite = abas ? Math.min(baseVisivel, abas.getBoundingClientRect().top) : baseVisivel;
  const base = s => { const e = painel.querySelector(s);
    return e ? Math.round(e.getBoundingClientRect().bottom) : null; };
  const ops = painel.querySelector('.cl-ops');
  return {
    limite: Math.round(limite),
    painel: Math.round(painel.getBoundingClientRect().bottom),
    rodape: base('.cl-rodape'),
    pronto: base('.cl-pronto'),
    altOps: ops ? Math.round(ops.getBoundingClientRect().height) : null,
    rolaDentro: ops ? ops.scrollHeight > ops.clientHeight + 1 : false
  };
});

async function conferir(p, nome, idCampo){
  await p.evaluate(i => app.abrirLista(i), idCampo);
  await p.waitForTimeout(800);
  const m = await medir(p);
  if(m.semPainel){ ok(`${nome}: o painel existe`, false, 'nenhum .cl-lista'); return; }
  const folga = m.limite - m.painel;
  const cortes = [];
  if(m.rodape !== null && m.rodape > m.limite) cortes.push('rodapé');
  if(m.pronto !== null && m.pronto > m.limite) cortes.push('Pronto');
  ok(`${nome}: nada do painel abaixo da dobra`, cortes.length === 0,
     `fora: ${cortes.join(' e ')} · limite=${m.limite} base=${m.painel} folga=${folga}`);
  ok(`${nome}: as opções ainda mostram duas linhas`, (m.altOps || 0) >= PISO,
     `altura das opções=${m.altOps}`);
  await p.evaluate(() => app.fecharLista());
  await p.waitForTimeout(400);
}

(async () => {
 const b = await chromium.launch();
 let primeiro = true;
 for(const [nome, w, h] of TELAS){
   const ctx = await b.newContext({ viewport:{ width:w, height:h } });
   const p = await ctx.newPage(); const errs = [];
   p.on('pageerror', e => errs.push(e.message));
   await p.goto(BASE); await p.waitForTimeout(1500);

   if(primeiro){
     await p.fill('#g-nome','Tallita Lima'); await p.fill('#g-senha','Gestora2026');
     await p.fill('#g-senha2','Gestora2026'); await p.fill('#g-codigo','424242');
     await p.click('button[type=submit]'); await p.waitForTimeout(2200);
     await p.click('text=Agora não'); await p.waitForTimeout(1000);
     await p.evaluate(() => app.demo(true)); await p.waitForTimeout(2500);
     primeiro = false;
   } else {
     await p.evaluate(() => app.ir('entrar')); await p.waitForTimeout(800);
     await p.fill('#f-login','tallita.lima'); await p.fill('#f-senha','Gestora2026');
     await p.click('#view button[type=submit]'); await p.waitForTimeout(2600);
     if(await p.locator('text=Agora não').count()){
       await p.click('text=Agora não'); await p.waitForTimeout(1000);
     }
   }

   console.log(`\n=== ${nome} — ${w}×${h} ===`);

   /* O caso relatado: registro rápido, lista de crianças, que é a única com rodapé
      ("+ Não está na lista") E botão Pronto — ou seja, a mais alta de todas. */
   await p.evaluate(() => app.iniciar('rapido')); await p.waitForTimeout(800);
   await conferir(p, 'rápido/crianças', 'kids');
   /* No registro rápido o campo de categoria se chama `cat-r`; `cat` é o do completo. */
   await conferir(p, 'rápido/categoria', 'cat-r');

   /* O formulário completo: a mesma lista de crianças, mas no passo 2, mais abaixo na
      página — o topo do painel começa noutro lugar, que é o que a conta tem de ver. */
   await p.evaluate(() => app.ir('home')); await p.waitForTimeout(600);
   await p.evaluate(() => app.iniciar('completo')); await p.waitForTimeout(800);
   await p.evaluate(() => app.irPasso(2)); await p.waitForTimeout(700);
   await conferir(p, 'completo/crianças', 'kids');

   ok(`${nome}: nenhum erro de JavaScript`, errs.length === 0, errs.join(' | '));
   await ctx.close();
 }
 await b.close();
 console.log(f.length ? `\n=== ${f.length} FALHARAM ===` : '\n=== TUDO PASSOU ===');
 process.exit(f.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
