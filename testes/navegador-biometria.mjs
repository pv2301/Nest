/* A biometria do aparelho, de ponta a ponta.

   O Chromium traz um autenticador virtual, acionado por CDP: ele assina de verdade,
   com chaves de verdade, e responde "a pessoa foi verificada" sem haver dedo nenhum.
   É o que permite testar isto sem um celular na mão — e testar de verdade, porque a
   assinatura que chega ao servidor é conferida pela biblioteca como qualquer outra.

   O que esta suíte trava:
   - cadastrar cria a chave no aparelho e guarda só a pública no servidor;
   - o portão da abertura entra pela biometria, sem senha;
   - entrar pela biometria funciona TAMBÉM sem sessão nenhuma — é o caso de quando o
     cookie de 30 dias vence;
   - uma biometria que o aparelho não reconhece não entra;
   - descadastrar no perfil tira a chave, e o portão volta a pedir a senha;
   - o desafio é de uso único: repetir a mesma resposta não entra duas vezes.

   WebAuthn exige contexto seguro. `http://localhost` é um, e o RP ID "localhost"
   funciona — é por isso que isto roda no servidor local sem TLS.

   Precisa de um servidor local novo. `npm run test:navegador` cuida disso. */

import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');

const BASE = process.env.BASE_TESTE || 'http://localhost:8222/';
let f = []; const ok = (n,c,x) => { if(c) console.log('  OK '+n);
  else { f.push(n); console.log('  XX '+n+(x?'\n       '+x:'')); } };

const tela = p => p.evaluate(() => document.getElementById('view').dataset.tela);
const texto = p => p.locator('#view').innerText();
const dentro = p => p.evaluate(() => {
  const c = document.getElementById('chrome');
  return !!c && c.getBoundingClientRect().height > 0;
});

/** Liga um autenticador de plataforma virtual nesta página. */
async function autenticadorVirtual(ctx, p, { verificado = true } = {}){
  const cdp = await ctx.newCDPSession(p);
  await cdp.send('WebAuthn.enable', { enableUI: false });
  const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2',
      ctap2Version: 'ctap2_1',
      /* "internal" é o que o navegador chama de autenticador de plataforma: a
         biometria do próprio aparelho, não uma chave USB. */
      transport: 'internal',
      hasResidentKey: true,          // chave descobrível: entrar sem digitar o login
      hasUserVerification: true,
      isUserVerified: verificado,    // o "dedo confere" que o sistema responderia
      automaticPresenceSimulation: true
    }
  });
  return { cdp, authenticatorId };
}

/** A chave, como o autenticador a tem AGORA — com o contador já incrementado.

    Cada aba do teste ganha um autenticador próprio, que é a nossa maneira de simular
    o aparelho sendo reaberto. Mas o contador de assinaturas sobe a cada uso e o
    servidor o compara com o que guardou: entregar a uma aba nova a foto da chave de
    antes do último uso faz o servidor recusar, e com razão — é a proteção contra
    repetição funcionando. Então a chave é sempre relida de quem a usou por último. */
async function lerChave({ cdp, authenticatorId }){
  const { credentials } = await cdp.send('WebAuthn.getCredentials', { authenticatorId });
  return credentials[0];
}
async function porChaveEm({ cdp, authenticatorId }, chave){
  await cdp.send('WebAuthn.addCredential', {
    authenticatorId, credential: { ...chave, rpId: 'localhost' }
  });
}

(async () => {
 const b = await chromium.launch();
 const ctx = await b.newContext({ viewport:{ width:430, height:900 } });
 const p = await ctx.newPage(); const errs = [];
 p.on('pageerror', e => errs.push(e.message));
 const { cdp, authenticatorId } = await autenticadorVirtual(ctx, p);

 await p.goto(BASE); await p.waitForTimeout(1500);
 await p.fill('#g-nome','Tallita Lima'); await p.fill('#g-senha','Gestora2026');
 await p.fill('#g-senha2','Gestora2026'); await p.fill('#g-codigo','424242');
 await p.click('button[type=submit]'); await p.waitForTimeout(2200);

 console.log('\n=== Com biometria no aparelho, a oferta fala de biometria ===');
 ok('a oferta apareceu depois do primeiro login',
    await tela(p) === 'biometria', 'tela: ' + await tela(p));
 const ofer = await texto(p);
 ok('e fala de biometria, não só de um toque',
    /biometria/i.test(ofer), ofer.slice(0, 300));
 ok('dizendo que o aparelho pode pedir o código dele — o que a web não deixa escolher',
    /c[óo]digo de desbloqueio/i.test(ofer), ofer.slice(0, 400));

 console.log('\n=== Cadastrar cria a chave no aparelho ===');
 await p.click('button:has-text("Usar a biometria deste aparelho")');
 await p.waitForTimeout(3500);
 ok('entrou no app depois de cadastrar', await dentro(p), 'tela: ' + await tela(p));
 const { credentials } = await cdp.send('WebAuthn.getCredentials', { authenticatorId });
 ok('o aparelho guardou uma chave', credentials.length === 1,
    'chaves: ' + credentials.length);
 ok('e ela é descobrível, senão não daria para entrar sem digitar o login',
    !!credentials[0].isResidentCredential);
 let chave = credentials[0];
 ok('o app anotou a pista local de que há biometria aqui',
    await p.evaluate(() => !!JSON.parse(localStorage.getItem('reg.bio') || 'null')));

 console.log('\n=== O perfil lista o aparelho cadastrado ===');
 await p.evaluate(() => app.ir('conta')); await p.waitForTimeout(1000);
 await p.click('button:has-text("Ver aparelhos com biometria")');
 await p.waitForTimeout(1800);
 const comLista = await texto(p);
 ok('a lista chegou do servidor', /Aparelhos com biometria/i.test(comLista),
    comLista.slice(0, 600));
 ok('com um aparelho, marcado como este', /· este/.test(comLista),
    comLista.slice(0, 600));
 ok('e dizendo de quando é', /cadastrado em \d{2}\/\d{2}\/\d{4}/.test(comLista),
    comLista.slice(0, 600));
 await p.evaluate(() => app.ir('home')); await p.waitForTimeout(700);

 console.log('\n=== O portão da abertura entra pela biometria, sem senha ===');
 const p2 = await ctx.newPage();
 const a2 = await autenticadorVirtual(ctx, p2);
 /* A chave vive no autenticador, não na aba: para a segunda aba enxergá-la, ela é
    copiada para o autenticador dela — é o mesmo aparelho, reaberto. */
 await porChaveEm(a2, chave);
 await p2.goto(BASE); await p2.waitForTimeout(2600);
 ok('a abertura para no portão', await tela(p2) === 'desbloquear',
    'tela: ' + await tela(p2));
 ok('e o portão oferece a biometria',
    (await p2.locator('button:has-text("Entrar com a biometria")').count()) === 1,
    await texto(p2));
 ok('sem campo de senha à frente, mas com ela ao alcance',
    (await p2.locator('#d-senha').count()) === 0
    && (await p2.locator('button:has-text("Usar a minha senha")').count()) === 1);
 await p2.click('button:has-text("Entrar com a biometria")');
 await p2.waitForTimeout(3500);
 ok('a biometria abre o app', await dentro(p2), 'tela: ' + await tela(p2));
 chave = await lerChave(a2);   // usou: o contador subiu

 console.log('\n=== "Usar a minha senha" é a saída quando a biometria falha ===');
 const p3 = await ctx.newPage();
 const a3 = await autenticadorVirtual(ctx, p3);
 await porChaveEm(a3, chave);
 await p3.goto(BASE); await p3.waitForTimeout(2600);
 await p3.click('button:has-text("Usar a minha senha")'); await p3.waitForTimeout(800);
 ok('o portão passa a pedir a senha', (await p3.locator('#d-senha').count()) === 1,
    await texto(p3));
 await p3.fill('#d-senha', 'Gestora2026');
 await p3.click('#view button[type=submit]'); await p3.waitForTimeout(3000);
 ok('e a senha entra', await dentro(p3), 'tela: ' + await tela(p3));

 console.log('\n=== Sem sessão nenhuma, a biometria ainda entra ===');
 /* É o caso que importa para a Miss: passaram os 30 dias do cookie, e ela não precisa
    lembrar a senha para voltar ao trabalho.

    Num CONTEXTO próprio, que já nasce sem cookie nenhum — limpar os cookies do
    contexto compartilhado derrubaria também a sessão das outras abas, e as asserções
    seguintes falhariam por um motivo que não é o que se está medindo. */
 const ctx4 = await b.newContext({ viewport:{ width:430, height:900 } });
 const p4 = await ctx4.newPage();
 const a4 = await autenticadorVirtual(ctx4, p4);
 await porChaveEm(a4, chave);
 await p4.goto(BASE); await p4.waitForTimeout(2200);
 ok('sem cookie, a abertura cai na tela de entrada', await tela(p4) === 'entrada',
    'tela: ' + await tela(p4));
 /* A pista local é o que faz a tela oferecer o botão. Noutro aparelho ela não
    existiria, e a entrada seria a de sempre. */
 await p4.evaluate(() => { try { localStorage.setItem('reg.bio',
   JSON.stringify({ login:'tallita.lima', id:'x', desde:'x' })); } catch {} });
 await p4.reload(); await p4.waitForTimeout(2400);
 ok('e a entrada oferece a biometria, sem pedir login',
    (await p4.locator('button:has-text("Entrar com a biometria")').count()) === 1,
    await texto(p4));
 await p4.click('button:has-text("Entrar com a biometria")');
 await p4.waitForTimeout(3500);
 ok('a biometria entra sem login nem senha', await dentro(p4), 'tela: ' + await tela(p4));
 chave = await lerChave(a4);
 await ctx4.close();

 console.log('\n=== Uma biometria de outro aparelho não entra ===');
 const ctx5 = await b.newContext({ viewport:{ width:430, height:900 } });
 const p5 = await ctx5.newPage();
 await autenticadorVirtual(ctx5, p5);   // autenticador virgem: chave que o servidor nunca viu
 await p5.goto(BASE); await p5.waitForTimeout(2200);
 await p5.evaluate(() => { try { localStorage.setItem('reg.bio',
   JSON.stringify({ login:'tallita.lima', id:'inventado', desde:'x' })); } catch {} });
 await p5.reload(); await p5.waitForTimeout(2400);
 const antesDeTentar = await tela(p5);
 await p5.click('button:has-text("Entrar com a biometria")').catch(() => {});
 await p5.waitForTimeout(3500);
 ok('não entrou', !(await dentro(p5)),
    'tela antes: ' + antesDeTentar + ', depois: ' + await tela(p5));
 ok('e a tela explica em vez de ficar muda',
    /biometria|cancel|n[ãa]o consegui/i.test(await texto(p5)),
    (await texto(p5)).slice(0, 300));
 await ctx5.close();

 console.log('\n=== Descadastrar no perfil tira a chave e volta a pedir a senha ===');
 await p2.evaluate(() => app.ir('conta')); await p2.waitForTimeout(1000);
 const perfil = await texto(p2);
 ok('o perfil mostra o estado da biometria deste aparelho',
    /Biometria deste aparelho/i.test(perfil), perfil.slice(0, 500));
 ok('e ela está ligada',
    (await p2.locator('.switch:has-text("Biometria deste aparelho")')
       .getAttribute('aria-pressed')) === 'true');
 await p2.locator('.switch:has-text("Biometria deste aparelho")').click();
 await p2.waitForTimeout(2600);
 ok('descadastrou', (await p2.locator('.switch:has-text("Biometria deste aparelho")')
       .getAttribute('aria-pressed')) === 'false', await texto(p2));

 const p6 = await ctx.newPage();
 const a6 = await autenticadorVirtual(ctx, p6);
 await porChaveEm(a6, chave);
 await p6.goto(BASE); await p6.waitForTimeout(2800);
 ok('a abertura seguinte não oferece mais a biometria',
    (await p6.locator('button:has-text("Entrar com a biometria")').count()) === 0,
    await texto(p6));

 console.log('\n=== O desafio é de uso único ===');
 /* Sem isto, quem interceptasse uma resposta entraria com ela de novo. */
 const duas = await p2.evaluate(async () => {
   const r = await fetch('/api', { method:'POST',
     headers:{'Content-Type':'application/json'},
     body: JSON.stringify({ acao:'bioOpcoesEntrada', dados:{} }) }).then(x => x.json());
   const id = r.dados.desafioId;
   const chamar = () => fetch('/api', { method:'POST',
     headers:{'Content-Type':'application/json'},
     body: JSON.stringify({ acao:'bioEntrar',
       dados:{ desafioId:id, resposta:{ id:'qualquer' } } }) }).then(x => x.json());
   const um = await chamar();
   const dois = await chamar();
   return { um: um.codigo || (um.ok ? 'ok' : 'erro'),
            dois: dois.codigo || (dois.ok ? 'ok' : 'erro') };
 });
 ok('a primeira tentativa morre na credencial desconhecida', duas.um === 'bio',
    JSON.stringify(duas));
 ok('e a segunda já não acha o desafio: ele foi consumido', duas.dois === 'desafio',
    JSON.stringify(duas));

 ok('nenhum erro de JavaScript', errs.length === 0, errs.join(' | '));
 await b.close();
 console.log(f.length ? `\n=== ${f.length} FALHARAM ===` : '\n=== TUDO PASSOU ===');
 process.exit(f.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
