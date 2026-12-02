/* O portão ao abrir o app.

   O que esta suíte trava: o app não pode abrir sozinho.

   Antes abria. O cookie de sessão vale 30 dias, e o arranque entrava direto com ele —
   bastava alguém abrir o site num aparelho deixado na sala, dentro desse prazo, e os
   registros das crianças estavam à vista sem pedir nada. Pior: desligar o "Desbloqueio
   rápido" no perfil não mudava isso, porque os dois ramos do arranque faziam
   exatamente a mesma coisa. A tela que pediria o desbloqueio existia e nunca era
   alcançada.

   A outra metade do que se trava aqui é o portão NÃO virar estorvo: dentro da mesma
   aba, recarregar não volta a pedir. É o que separa "a pessoa abriu o app" de "a
   página se recarregou" — inclusive o recarregamento que aplica versão nova, que de
   outro modo jogaria a Miss para fora no meio do trabalho.

   A aba é a fronteira porque a marca mora em sessionStorage: o Playwright dá a cada
   página do mesmo contexto o mesmo cookie e o mesmo localStorage, e um sessionStorage
   próprio — que é exatamente o que um aparelho faz quando se fecha e reabre o app.

   Precisa de um servidor local novo. `npm run test:navegador` cuida disso. */

import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');

const BASE = process.env.BASE_TESTE || 'http://localhost:8222/';
let f = []; const ok = (n,c,x) => { if(c) console.log('  OK '+n);
  else { f.push(n); console.log('  XX '+n+(x?'\n       '+x:'')); } };

const tela = p => p.evaluate(() => document.getElementById('view').dataset.tela);
const texto = p => p.locator('#view').innerText();
/* A barra superior só é desenhada dentro do app: é a prova de que se entrou. */
const dentro = p => p.evaluate(() => {
  const c = document.getElementById('chrome');
  return !!c && c.getBoundingClientRect().height > 0;
});

(async () => {
 const b = await chromium.launch();
 const ctx = await b.newContext({ viewport:{ width:430, height:900 } });
 const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
 await p.goto(BASE); await p.waitForTimeout(1500);
 await p.fill('#g-nome','Tallita Lima'); await p.fill('#g-senha','Gestora2026');
 await p.fill('#g-senha2','Gestora2026'); await p.fill('#g-codigo','424242');
 await p.click('button[type=submit]'); await p.waitForTimeout(2000);
 await p.click('text=Agora não'); await p.waitForTimeout(1000);

 console.log('\n=== Entrar com a senha entra, sem portão pelo caminho ===');
 ok('está dentro do app', await dentro(p), 'tela: ' + await tela(p));
 ok('e não parou no portão', await tela(p) !== 'desbloquear', 'tela: ' + await tela(p));

 console.log('\n=== Recarregar no meio do uso NÃO volta a pedir ===');
 /* Se pedisse, o recarregamento que aplica uma versão nova expulsaria a Miss do
    trabalho — e o puxar-para-atualizar também. */
 await p.reload(); await p.waitForTimeout(2600);
 ok('continua dentro depois de recarregar', await dentro(p), 'tela: ' + await tela(p));
 ok('o portão não apareceu', await tela(p) !== 'desbloquear', 'tela: ' + await tela(p));

 console.log('\n=== Abrir o app de novo (outra aba) PEDE ===');
 /* Mesmo cookie, mesmo localStorage, sessionStorage próprio: é o aparelho reaberto. */
 const p2 = await ctx.newPage();
 await p2.goto(BASE); await p2.waitForTimeout(2600);
 ok('para no portão', await tela(p2) === 'desbloquear', 'tela: ' + await tela(p2));
 ok('e NÃO está dentro do app', !(await dentro(p2)), 'tela: ' + await tela(p2));
 const t2 = await texto(p2);
 ok('o portão diz quem é, para não se entrar na conta de outra pessoa',
    /Tallita/i.test(t2) && /tallita\.lima/i.test(t2), t2.slice(0, 300));
 ok('e oferece entrar com outra conta', /outra conta/i.test(t2), t2.slice(0, 300));
 /* O portão é tela de fora do app: nada do app pode ser desenhado atrás dele — nem a
    barra de abas, nem lista nenhuma. (O título da marca no alto, "Registro interno de
    ocorrência", é a identidade da escola e aparece em toda tela de fora.) */
 ok('não desenha nada do app atrás do portão',
    (await p2.locator('.tabbar').count()) === 0
    && (await p2.locator('#view .item').count()) === 0,
    'abas: ' + await p2.locator('.tabbar').count()
    + ', itens: ' + await p2.locator('#view .item').count());

 console.log('\n=== Com o desbloqueio rápido DESLIGADO, o portão pede a senha ===');
 /* É o estado de quem respondeu "Agora não" — e é o que a etiqueta do interruptor
    promete: ligado, entrar sem digitar a senha; desligado, digitá-la. */
 ok('há campo de senha', (await p2.locator('#d-senha').count()) === 1, t2.slice(0, 300));
 ok('e não há botão de um toque só',
    (await p2.locator('button:text-is("Desbloquear")').count()) === 0);

 await p2.fill('#d-senha', 'SenhaErrada1'); await p2.waitForTimeout(200);
 await p2.click('#view button[type=submit]'); await p2.waitForTimeout(2600);
 ok('senha errada não passa', !(await dentro(p2)), 'tela: ' + await tela(p2));
 ok('e o portão explica', /não consegui entrar|senha|incorret/i.test(await texto(p2)),
    (await texto(p2)).slice(0, 200));

 await p2.fill('#d-senha', 'Gestora2026'); await p2.waitForTimeout(200);
 await p2.click('#view button[type=submit]'); await p2.waitForTimeout(3000);
 ok('senha certa entra', await dentro(p2), 'tela: ' + await tela(p2));

 console.log('\n=== Ligar o desbloqueio rápido troca o portão por um toque ===');
 await p2.evaluate(() => app.ir('conta')); await p2.waitForTimeout(900);
 await p2.locator('.switch:has-text("Desbloqueio rápido")').click();
 await p2.waitForTimeout(900);
 ok('o interruptor ficou ligado',
    (await p2.locator('.switch:has-text("Desbloqueio rápido")').getAttribute('aria-pressed')) === 'true');
 ok('e o aviso diz o que muda na próxima abertura, não só "ativado"',
    /próxima abertura/i.test(await p2.locator('body').innerText()),
    (await p2.locator('body').innerText()).slice(-240));

 const p3 = await ctx.newPage();
 await p3.goto(BASE); await p3.waitForTimeout(2600);
 ok('abrindo de novo, o portão continua aparecendo', await tela(p3) === 'desbloquear',
    'tela: ' + await tela(p3));
 ok('mas agora com botão, sem campo de senha',
    (await p3.locator('button:text-is("Desbloquear")').count()) === 1
    && (await p3.locator('#d-senha').count()) === 0, await texto(p3));
 await p3.click('button:text-is("Desbloquear")'); await p3.waitForTimeout(3000);
 ok('o toque entra', await dentro(p3), 'tela: ' + await tela(p3));

 console.log('\n=== Desligar volta a pedir a senha: o interruptor desliga de verdade ===');
 /* Era o defeito mais sério: o aviso dizia "desativado" e nada era desativado. */
 await p3.evaluate(() => app.ir('conta')); await p3.waitForTimeout(900);
 await p3.locator('.switch:has-text("Desbloqueio rápido")').click();
 await p3.waitForTimeout(900);
 ok('o interruptor ficou desligado',
    (await p3.locator('.switch:has-text("Desbloqueio rápido")').getAttribute('aria-pressed')) === 'false');
 const p4 = await ctx.newPage();
 await p4.goto(BASE); await p4.waitForTimeout(2600);
 ok('e a abertura seguinte pede a senha de novo',
    await tela(p4) === 'desbloquear' && (await p4.locator('#d-senha').count()) === 1,
    'tela: ' + await tela(p4));

 console.log('\n=== "Entrar com outra conta" encerra a sessão ===');
 await p4.click('text=Entrar com outra conta'); await p4.waitForTimeout(2200);
 ok('cai na tela de entrada', await tela(p4) === 'entrada', 'tela: ' + await tela(p4));
 const p5 = await ctx.newPage();
 await p5.goto(BASE); await p5.waitForTimeout(2600);
 ok('e abrir de novo não encontra mais sessão nenhuma',
    await tela(p5) === 'entrada', 'tela: ' + await tela(p5));

 console.log('\n=== Sem biometria no aparelho, a oferta não a promete ===');
 /* Esta suíte roda sem autenticador virtual, então o navegador responde que não há
    biometria de plataforma — é o caso do computador da sala, sem leitor. A oferta tem
    de falar do toque, e não do dedo. Quem cobre o caso com biometria é
    navegador-biometria.mjs, que liga um autenticador virtual. */
 await p5.evaluate(() => app.ir('entrar')); await p5.waitForTimeout(900);
 await p5.fill('#f-login', 'tallita.lima'); await p5.fill('#f-senha', 'Gestora2026');
 await p5.click('#view button[type=submit]'); await p5.waitForTimeout(2800);
 ok('depois do login vem a oferta de desbloqueio rápido',
    await tela(p5) === 'biometria', 'tela: ' + await tela(p5));
 const t5 = await texto(p5);
 ok('ela fala do toque, porque é o que este aparelho tem',
    /um toque/i.test(t5), t5.slice(0, 300));
 ok('e não promete digital nem rosto',
    !/digital|biometr|rosto/i.test(t5), t5.slice(0, 300));

 ok('nenhum erro de JavaScript', errs.length === 0, errs.join(' | '));
 await b.close();
 console.log(f.length ? `\n=== ${f.length} FALHARAM ===` : '\n=== TUDO PASSOU ===');
 process.exit(f.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
