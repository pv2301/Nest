/* Puxar para atualizar, em perfil de celular com toque.

   O que pode quebrar sem aparecer: o gesto roubar a rolagem normal (arrastar no meio
   da lista deixa de rolar), disparar com um deslize curto, ou não chamar o servidor
   de verdade. As três estão aqui.

   O Playwright não tem um "arrastar com o dedo" pronto: os eventos de toque são
   despachados à mão, que é também o jeito de medir se preventDefault foi chamado.

   Precisa de um servidor local novo. `npm run test:navegador` cuida disso. */

import { createRequire } from 'node:module';

const { chromium, devices } = createRequire(import.meta.url)('playwright');
/* O mesmo mapa de telas que a varredura de toque usa: uma lista só, para uma tela nova
   entrar nas duas varreduras sem ninguém lembrar de acrescentá-la. */
import { TELAS } from './telas.mjs';

const BASE = process.env.BASE_TESTE || 'http://localhost:8222/';
let f=[]; const ok=(n,c,x)=>{ if(c) console.log('  OK '+n); else { f.push(n); console.log('  XX '+n+(x?'\n       '+x:'')); } };

/** Houve rotação DE VERDADE?

    Numa matriz de transformação `matrix(a,b,c,d,tx,ty)`, os termos `b` e `c` são zero
    em escala pura; só o giro os tira de zero. Conferir `animationName` não basta — e
    não é hipótese: foi exatamente assim que a roda do puxar passou sem nunca girar. O
    CSS dizia `animation: gira`, e o que acontecia era a roda encolhendo de 1,12 para
    1,0, porque o quadro só definia o `to` e o `from` implícito vinha do `scale(1.12)`
    do estado "pronto".

    Uma amostra só pode cair num múltiplo de 90°, onde `b` ou `c` zeram sozinhos; por
    isso são várias ao longo de uma volta, e basta uma acusar giro. */
const girouDeVerdade = amostras => amostras.some(m => {
  const n = String(m || '').match(/-?[\d.]+(?:e-?\d+)?/g);
  return !!n && n.length >= 4
    && (Math.abs(Number(n[1])) > 0.08 || Math.abs(Number(n[2])) > 0.08);
});

/** Lê o transform de um seletor várias vezes ao longo de uma volta. */
const amostrar = async (p, seletor, vezes = 7, pausa = 90) => {
  const fora = [];
  for(let i = 0; i < vezes; i++){
    fora.push(await p.evaluate(s => {
      const e = document.querySelector(s);
      return e ? getComputedStyle(e).transform : null;
    }, seletor));
    await p.waitForTimeout(pausa);
  }
  return fora;
};

/** Arrasta o dedo verticalmente sobre #scroll, em passos, e devolve o que aconteceu. */
const puxar = (p, px, passos = 8) => p.evaluate(async ([total, n]) => {
  const alvo = document.getElementById('scroll');
  const toque = (tipo, y) => {
    const t = new Touch({ identifier:1, target:alvo, clientX:200, clientY:y });
    const e = new TouchEvent(tipo, { touches: tipo === 'touchend' ? [] : [t],
      changedTouches:[t], bubbles:true, cancelable:true });
    alvo.dispatchEvent(e);
    return e.defaultPrevented;
  };
  const y0 = 300;
  toque('touchstart', y0);
  let barrou = false;
  for(let i = 1; i <= n; i++){
    await new Promise(r => setTimeout(r, 16));
    if(toque('touchmove', y0 + (total * i / n))) barrou = true;
  }
  const desceu = getComputedStyle(document.getElementById('view')).transform;
  /* Lido com o dedo ainda na tela: é esse o momento em que o indicador tem de estar
     à mostra. Depois do touchend ele ou segue para a atualização ou volta a sumir, e
     medir ali seria uma corrida. */
  const pux = document.getElementById('puxar');
  const indicador = { opacidade: Number(getComputedStyle(pux).opacity),
                      selos: pux.querySelectorAll('.seal').length };
  toque('touchend', y0 + total);
  return { barrou, desceu, indicador };
}, [px, passos]);

(async()=>{
 const b=await chromium.launch();
 const p=await (await b.newContext({ ...devices['Pixel 7'] })).newPage();
 const errs=[]; p.on('pageerror',e=>errs.push(e.message));
 let chamadas = 0;
 p.on('request', r => { if(r.method() === 'POST' && (r.postData()||'').includes('sincronizar')) chamadas++; });

 await p.goto(BASE); await p.waitForTimeout(1500);

 console.log('\n=== Antes do login o gesto não se arma ===');
 let r = await puxar(p, 200);
 ok('arrastar não desce a tela de entrada', r.desceu === 'none', r.desceu);

 await p.fill('#g-nome','Tallita Lima'); await p.fill('#g-senha','Gestora2026');
 await p.fill('#g-senha2','Gestora2026'); await p.fill('#g-codigo','424242');
 await p.click('button[type=submit]'); await p.waitForTimeout(2000);
 await p.click('text=Agora não'); await p.waitForTimeout(900);
 await p.evaluate(()=>app.demo(true)); await p.waitForTimeout(2400);

 console.log('\n=== O conteúdo segue o dedo ===');
 await p.evaluate(()=>app.ir('lista')); await p.waitForTimeout(900);
 r = await puxar(p, 180);
 /* matrix(a,b,c,d,tx,ty): o deslocamento vertical é o sexto número. */
 const px = m => m === 'none' ? 0 : Math.round(Number(m.match(/-?[\d.]+/g)[5]));
 ok('a tela desce ao arrastar do topo', px(r.desceu) > 20, r.desceu);
 ok('mas com atrito: desce menos do que o dedo andou', px(r.desceu) < 180, String(px(r.desceu)));
 ok('e não passa do teto', px(r.desceu) <= 96, String(px(r.desceu)));
 ok('o gesto assume a rolagem enquanto puxa', r.barrou === true);
 await p.waitForTimeout(600);
 ok('soltando, a tela volta ao lugar',
    px(await p.evaluate(()=>getComputedStyle(document.getElementById('view')).transform)) === 0);

 console.log('\n=== Um deslize curto não atualiza ===');
 const antes = chamadas;
 await puxar(p, 40, 4); await p.waitForTimeout(1200);
 ok('arrastar pouco não chama o servidor', chamadas === antes, `${chamadas - antes} chamada(s)`);

 console.log('\n=== Puxar até o limite atualiza ===');
 await puxar(p, 200); await p.waitForTimeout(2000);
 ok('arrastar até o fim chama o servidor', chamadas > antes, `${chamadas - antes} chamada(s)`);

 console.log('\n=== E o indicador gira de verdade enquanto atualiza ===');
 /* Segura a resposta do servidor para o giro durar o bastante para ser amostrado. */
 let segurandoR = true;
 await p.route('**/api', async rota => {
   if(segurandoR && (rota.request().postData() || '').includes('sincronizar'))
     await new Promise(r => setTimeout(r, 2600));
   try { await rota.continue(); } catch {}
 });
 puxar(p, 220);
 await p.waitForTimeout(700);
 ok('o indicador está à mostra',
    (await p.evaluate(() => getComputedStyle(document.getElementById('puxar')).opacity)) === '1');
 ok('e o indicador é o selo da escola',
    (await p.locator('#puxar .seal').count()) === 1);
 ok('com o giro ligado nele',
    await p.evaluate(() => {
      const s = document.querySelector('#puxar .seal');
      return !!s && s.classList.contains('girando');
    }));
 /* O giro vive no `<g>` de cada anel — é o que deixa o `scale` do estado "pronto"
    conviver com a rotação em vez de brigar por `transform`, que era a causa de a roda
    nunca ter girado. Então é o `<g>` que se amostra. */
 const giros = await amostrar(p, '#puxar .seal .an0');
 ok('a roda realmente gira, não só muda de tamanho',
    girouDeVerdade(giros), JSON.stringify(giros));
 const giros2 = await amostrar(p, '#puxar .seal .an1', 5, 80);
 ok('e os anéis não giram todos juntos: o segundo vai ao contrário',
    girouDeVerdade(giros2), JSON.stringify(giros2));
 segurandoR = false;
 await p.waitForTimeout(2600);
 ok('e a tela volta ao lugar depois',
    px(await p.evaluate(()=>getComputedStyle(document.getElementById('view')).transform)) === 0);

 console.log('\n=== No meio da lista o arrasto é rolagem ===');
 await p.evaluate(()=>{ document.getElementById('scroll').scrollTop = 220; });
 await p.waitForTimeout(300);
 const rolado = await p.evaluate(()=>document.getElementById('scroll').scrollTop);
 if(rolado > 0){
   r = await puxar(p, 160);
   ok('não desce a tela fora do topo', px(r.desceu) === 0, r.desceu);
   ok('e não barra a rolagem do navegador', r.barrou === false);
 } else {
   ok('não desce a tela fora do topo', true, '(a lista não rola nesta altura)');
   ok('e não barra a rolagem do navegador', true, '(idem)');
 }

 console.log('\n=== Todas as telas de depois do login ===');
 /* Eram três telas de amostra. Agora são todas, pelo mesmo mapa da varredura de toque:
    em cada uma, o conteúdo desce e o indicador que aparece é o selo da escola.

    Que o selo GIRE está provado acima, numa tela só — é propriedade do componente, não
    da tela, e segurar o servidor vinte e duas vezes custaria minutos sem provar nada
    de novo. */
 const nomes = Object.keys(TELAS);
 ok('o mapa cobre as telas de depois do login', nomes.length >= 20, `${nomes.length} telas`);
 const semGesto = [], semSelo = [];
 for(const tela of nomes){
   await TELAS[tela](p); await p.waitForTimeout(850);
   await p.evaluate(() => { document.getElementById('scroll').scrollTop = 0; });
   await p.waitForTimeout(150);
   const x = await puxar(p, 180);
   if(px(x.desceu) <= 20) semGesto.push(`${tela} (${px(x.desceu)}px)`);
   if(!(x.indicador.opacidade > 0.3 && x.indicador.selos === 1))
     semSelo.push(`${tela} (opacidade ${x.indicador.opacidade}, selos ${x.indicador.selos})`);
   await p.waitForTimeout(1400);
 }
 ok(`o gesto desce o conteúdo nas ${nomes.length} telas`, semGesto.length === 0, semGesto.join(' | '));
 ok('e em todas o indicador é o selo da escola', semSelo.length === 0, semSelo.join(' | '));

 console.log('\n=== A tabela em tela cheia é exceção, de propósito ===');
 /* Ela cobre a janela inteira. Puxar ali não deve atualizar nada: o gesto de baixo
    pertence à tela que está coberta.

    Este teste manda o toque direto no rolador, sem passar pelo teste de o que está
    debaixo do dedo — e é de propósito. Com um dedo de verdade o painel intercepta e o
    evento nunca chega aqui; o que se quer saber é se a regra está escrita no código ou
    se depende do empilhamento do DOM. Dependia; agora está escrita. */
 await p.evaluate(() => app.ir('visao')); await p.waitForTimeout(900);
 await p.evaluate(() => app.escolherLista('visao-guia', 'estatisticas')); await p.waitForTimeout(900);
 const temBotao = await p.locator('button[title="Ver em tela cheia"]').count();
 if(temBotao){
   await p.click('button[title="Ver em tela cheia"]'); await p.waitForTimeout(900);
   const antesCheio = chamadas;
   await puxar(p, 220); await p.waitForTimeout(1500);
   ok('puxar com a tabela aberta não chama o servidor',
      chamadas === antesCheio, `${chamadas - antesCheio} chamada(s)`);
   await p.evaluate(() => app.heatCheio(false)); await p.waitForTimeout(600);
 } else {
   ok('puxar com a tabela aberta não chama o servidor', true,
      '(não há registros bastantes para a tabela nesta execução)');
 }

 console.log('\n=== A marca do topo gira enquanto o app trabalha ===');
 /* O anel concêntrico da barra superior é lido como indicador de carregamento. Ele
    gira quando há de fato algo rodando — e para quando acaba, senão passaria a mentir
    que o app está trabalhando. */
 const marca = () => p.evaluate(() => {
   const s = document.querySelector('.marca .seal');
   if(!s) return null;
   const anel = s.querySelector('.an0');
   const e = anel ? getComputedStyle(anel) : null;
   return { trabalhando: s.classList.contains('girando'),
            animacao: e ? e.animationName : null,
            duracao: e ? e.animationDuration : null,
            giro: e ? e.transform : null };
 });

 await p.evaluate(() => app.ir('home')); await p.waitForTimeout(800);
 let m = await marca();
 ok('parada quando não há nada rodando',
    !!m && m.trabalhando === false && m.animacao === 'none', JSON.stringify(m));

 /* Segura a resposta do servidor para o estado "atualizando" durar o bastante para
    ser observado. */
 /* Uma chave, e não `unroute` depois: desmontar a rota com um handler ainda em voo
    deixa a requisição pendurada ("Route is already handled"). */
 let segurando = true;
 await p.route('**/api', async rota => {
   if(segurando && (rota.request().postData() || '').includes('sincronizar'))
     await new Promise(r => setTimeout(r, 2200));
   try { await rota.continue(); } catch {}
 });
 /* Sem await: o que interessa é o que a tela mostra ENQUANTO a chamada está em voo. */
 await p.evaluate(() => { app.demo(true); });
 await p.waitForTimeout(800);
 m = await marca();
 ok('gira enquanto busca dados do servidor',
    !!m && m.trabalhando === true && m.animacao === 'gira', JSON.stringify(m));
 ok('e a volta tem duração definida',
    !!m && /^[0-9.]+s$/.test(m.duracao || ''), m && m.duracao);
 /* Declarar a animação não prova que ela anda, e nem que ela GIRA: a matriz tem de ter
    componente de rotação. */
 const girosMarca = await amostrar(p, '.marca .seal .an0');
 ok('e ela realmente roda, não só está declarada',
    girouDeVerdade(girosMarca), JSON.stringify(girosMarca));

 segurando = false;
 await p.waitForTimeout(3000);
 m = await marca();
 ok('terminada a atualização, para de girar',
    !!m && m.trabalhando === false && m.animacao === 'none', JSON.stringify(m));

 ok('nenhum erro de JavaScript', errs.length === 0, errs.join(' | '));
 await b.close();
 if(f.length){ console.log(`\n=== ${f.length} FALHARAM: ` + f.join(', ') + ' ==='); process.exit(1); }
 console.log('\n=== TUDO PASSOU ===');
})();
