/* O aviso de versão nova e o recarregamento, conferidos no navegador.

   A decisão é pura e está travada em atualizacao.test.mjs. O que só se vê aqui: que a
   faixa é discreta e fica no alto ao centro, que tocar nela aplica, que ela sai em
   trinta segundos, que um registro em preenchimento segura o recarregamento, e — o que
   mais importa — que **ao entrar, código velho é recarregado na hora e em silêncio**.

   Como o cenário é montado: a versão em uso vem do commit carimbado DENTRO do código
   (`versao-carimbada.mjs`), e esta suíte intercepta `assets/versao.json` para o
   servidor passar a servir outro commit. É exatamente o que acontece quando se publica
   e o aparelho continua com o js de antes — o caso que, antes do carimbo, era
   indetectável, porque a versão "em uso" também vinha do servidor.

   Precisa de um servidor local novo: `npm run test:navegador` cuida disso. */

import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const { SEGUNDOS_AVISO } = await import('../assets/js/atualizacao.mjs');
const { VERSAO, COMMIT } = await import('../assets/js/versao-carimbada.mjs');

const BASE = process.env.BASE_TESTE || 'http://localhost:8222/';

let f = []; const ok = (n, c, x) => { if(c) console.log('  OK ' + n);
  else { f.push(n); console.log('  XX ' + n + (x ? '\n       ' + x : '')); } };

const FAIXA = '.aviso-versao';
const guardado = (p, k) => p.evaluate(c => localStorage.getItem(c), k);
const limparMarcas = p => p.evaluate(() => {
  localStorage.removeItem('reg.versaoPendente');
  localStorage.removeItem('reg.versaoRecarregada');
});

(async () => {
 const b = await chromium.launch();
 const ctx = await b.newContext({ viewport:{ width:430, height:900 } });
 const p = await ctx.newPage();
 const errs = []; p.on('pageerror', e => errs.push(e.message));

 await p.goto(BASE); await p.waitForTimeout(1500);

 await p.fill('#g-nome', 'Tallita Lima'); await p.fill('#g-senha', 'Gestora2026');
 await p.fill('#g-senha2', 'Gestora2026'); await p.fill('#g-codigo', '424242');
 await p.click('button[type=submit]'); await p.waitForTimeout(2000);
 await p.click('text=Agora não'); await p.waitForTimeout(1200);

 console.log('\n=== O número da versão, na entrada e na ajuda ===');
 /* "Publicada em 26/11 às 15:45" obrigava a comparar duas datas de cabeça. Um número
    se diz por telefone, e é o que se pede a quem relata um problema.

    Na ajuda a data vem junto, porque ali há espaço para a pergunta seguinte — "de
    quando é esta?" —, mas sem o rótulo "publicada em", que só ocupava linha. */
 await p.evaluate(() => app.ir('ajuda')); await p.waitForTimeout(900);
 const textoAjuda = await p.locator('#view').innerText();
 ok(`a ajuda mostra v${VERSAO}`, textoAjuda.includes('v' + VERSAO), textoAjuda.slice(-200));
 ok('com a data ao lado, separada por ponto medial',
    new RegExp('v' + VERSAO.replace(/\./g, '\\.') + '\\s*·\\s*\\d{2}/\\d{2}/\\d{4}').test(textoAjuda),
    textoAjuda.slice(-200));
 ok('e sem o rótulo "publicada em"',
    !/publicada em/i.test(textoAjuda), textoAjuda.slice(-200));
 /* Depois do rodapé de confidencialidade, que é o último dado da página. */
 ok('abaixo da linha de confidencialidade',
    textoAjuda.lastIndexOf('v' + VERSAO) > textoAjuda.toLowerCase().lastIndexOf('confidencial'),
    textoAjuda.slice(-200));
 await p.evaluate(() => app.ir('home')); await p.waitForTimeout(700);

 /* A tela de entrada de verdade: numa base vazia a primeira tela é a de configuração,
    e o número sai na entrada, que é o que foi pedido. Com a escola já configurada,
    sair da conta mostra a entrada. */
 await p.evaluate(() => app.sair()); await p.waitForTimeout(1300);
 const textoEntrada = await p.locator('#view').innerText();
 ok(`a tela de entrada mostra v${VERSAO}`,
    textoEntrada.includes('v' + VERSAO), textoEntrada.slice(-200));
 ok('abaixo da linha de confidencialidade, e não sob o logo',
    textoEntrada.lastIndexOf('v' + VERSAO) > textoEntrada.toLowerCase().lastIndexOf('confidencial'),
    textoEntrada.slice(-200));
 ok('sem data na entrada: ali o número basta',
    !/\d{2}\/\d{2}\/\d{4}/.test(textoEntrada.slice(textoEntrada.lastIndexOf('v' + VERSAO))),
    textoEntrada.slice(-120));

 /* Volta a entrar, que é o estado de que o resto da suíte parte. */
 await p.evaluate(() => app.ir('entrar')); await p.waitForTimeout(900);
 await p.fill('#f-login', 'tallita.lima'); await p.fill('#f-senha', 'Gestora2026');
 await p.click('button[type=submit]'); await p.waitForTimeout(2600);
 /* Entrar de novo oferece a biometria de novo, e essa tela não tem barra superior —
    o que deixaria vazias as medidas de posição da faixa, mais abaixo. */
 const perguntaBiometria = await p.locator('text=Agora não').count();
 if(perguntaBiometria){ await p.click('text=Agora não'); await p.waitForTimeout(1200); }

 console.log('\n=== Código em dia: nada aparece ===');
 /* O resto da suíte mede a faixa em relação à barra superior; sem sessão não há barra,
    e a comparação passaria sem provar nada. Esta asserção impede isso. */
 ok('estamos dentro do app, com a barra superior desenhada',
    (await p.evaluate(() => document.getElementById('chrome').getBoundingClientRect().height)) > 0,
    'tela: ' + await p.evaluate(() => document.getElementById('view').dataset.tela));
 ok('entrou sem faixa de aviso', (await p.locator(FAIXA).count()) === 0);
 const servido = await p.evaluate(async () =>
   (await (await fetch('assets/versao.json', { cache:'no-store' })).json()).commit);
 /* Se estes dois divergirem, o carimbo foi feito pela metade — e é o teste de nó que
    trava isso. Aqui a igualdade é o ponto de partida do cenário. */
 ok('o commit carimbado no código é o que o servidor serve',
    COMMIT === servido, `código ${COMMIT} vs servidor ${servido}`);

 /* Daqui para a frente é a suíte que decide o que o servidor serve. O código continua
    sendo o que é: é essa diferença que o carimbo tornou visível. */
 const UM = COMMIT + 'x1', DOIS = COMMIT + 'x2', TRES = COMMIT + 'x3';
 let servindo = UM;
 /* `fila` serve commits diferentes em requisições seguidas, para dar conta do caso em
    que o recarregamento traz código novo de verdade: a primeira leitura vê a versão
    nova, e a seguinte já vê o aparelho em dia. Vazia, vale o `servindo`. */
 let fila = [];
 await p.route('**/assets/versao.json', r => r.fulfill({ status:200,
   contentType:'application/json',
   body: JSON.stringify({ publicado:'2026-12-01T09:00:00',
                          commit: fila.length ? fila.shift() : servindo }) }));

 console.log('\n=== Com o app aberto, a faixa avisa primeiro ===');
 await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
 await p.waitForSelector(FAIXA, { timeout: 9000 }).catch(() => null);
 ok('a faixa apareceu', (await p.locator(FAIXA).count()) === 1);
 ok('e diz "Nova versão disponível"',
    /Nova versão disponível/.test(await p.locator(FAIXA).innerText().catch(() => '')),
    await p.locator(FAIXA).innerText().catch(() => '(sem faixa)'));
 /* Guardado ao APARECER, não ao sair: fechar a aba no segundo dez não pode fazer a
    próxima vez esquecer que havia versão nova. */
 ok('o commit ficou pendente assim que o aviso apareceu',
    (await guardado(p, 'reg.versaoPendente')) === UM, await guardado(p, 'reg.versaoPendente'));

 console.log('\n=== Discreta, e ainda assim alcançável pelo dedo ===');
 const caixa = await p.evaluate(() => {
   const e = document.querySelector('.aviso-versao');
   if(!e) return null;
   const r = e.getBoundingClientRect(), s = getComputedStyle(e);
   const barra = document.getElementById('chrome').getBoundingClientRect();
   return { topo:r.top, meio:r.left + r.width / 2, centroDaTela: window.innerWidth / 2,
            altura:r.height, fonte: parseFloat(s.fontSize),
            corpo: parseFloat(getComputedStyle(document.body).fontSize),
            posicao:s.position, fimDaBarra: Math.round(barra.bottom) };
 });
 console.log('  (faixa: ' + JSON.stringify(caixa) + ')');
 ok('fica no alto', !!caixa && caixa.topo > 0 && caixa.topo < 140, JSON.stringify(caixa));
 ok('e a barra existe, senão a comparação abaixo não prova nada',
    !!caixa && caixa.fimDaBarra > 0, JSON.stringify(caixa));
 /* No alto, mas não POR CIMA da barra: ali ela cobriria o nome de quem está logado
    por trinta segundos, o que parece defeito. */
 ok('e logo abaixo da barra superior, sem cobri-la',
    !!caixa && caixa.topo >= caixa.fimDaBarra && caixa.topo <= caixa.fimDaBarra + 20,
    JSON.stringify(caixa));
 ok('e ao centro', !!caixa && Math.abs(caixa.meio - caixa.centroDaTela) <= 2, JSON.stringify(caixa));
 ok('a letra é menor que a do corpo', !!caixa && caixa.fonte < caixa.corpo,
    `${caixa && caixa.fonte} vs ${caixa && caixa.corpo}`);
 /* O que cresce para o dedo é o espaçamento, não a letra. */
 ok('e a altura dá 44px para o dedo', !!caixa && caixa.altura >= 44, String(caixa && caixa.altura));
 ok('flutua, não empurra a tela para baixo', !!caixa && caixa.posicao === 'fixed');

 console.log('\n=== Tocar aplica — e um recarregamento que não traz código novo não repete ===');
 /* Aqui o recarregamento NÃO traz código novo, de propósito: o carimbo do código é o
    mesmo de antes, porque não houve publicação de verdade. É o cenário do cache
    teimoso, e a trava tem de impedir o laço. */
 const navegou = new Promise(r => p.once('framenavigated', () => r(true)));
 await p.locator(FAIXA).click();
 ok('a página recarregou',
    await Promise.race([navegou, new Promise(r => setTimeout(r, 9000, false))]) === true);
 await p.waitForTimeout(3000);
 ok('o commit entrou na marca de "já recarreguei por este"',
    (await guardado(p, 'reg.versaoRecarregada')) === UM, await guardado(p, 'reg.versaoRecarregada'));
 let extras = 0;
 const contarExtras = () => extras++;
 p.on('framenavigated', contarExtras);
 await p.waitForTimeout(3000);
 ok('e NÃO recarregou de novo, em laço', extras === 0, String(extras));
 ok('em vez disso, avisa — e quem toca decide', (await p.locator(FAIXA).count()) === 1);
 p.off('framenavigated', contarExtras);

 console.log(`\n=== Não tocando, a faixa sai em ${SEGUNDOS_AVISO}s ===`);
 servindo = DOIS;
 await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
 await p.waitForTimeout(2500);
 ok('a faixa está lá com o commit seguinte', (await p.locator(FAIXA).count()) === 1);
 ok('e ele ficou pendente', (await guardado(p, 'reg.versaoPendente')) === DOIS,
    await guardado(p, 'reg.versaoPendente'));
 await p.waitForTimeout((SEGUNDOS_AVISO - 2.5) * 1000 + 1500);
 ok(`aos ${SEGUNDOS_AVISO}s saiu sozinha`, (await p.locator(FAIXA).count()) === 0);
 ok('e o commit continua pendente para a próxima vez',
    (await guardado(p, 'reg.versaoPendente')) === DOIS);

 console.log('\n=== Com um registro em preenchimento, não recarrega ===');
 /* O rascunho é gravado a cada redesenho, mas digitar não redesenha: recarregar no
    meio de uma frase perderia a última coisa escrita. */
 await p.evaluate(() => app.iniciar('rapido')); await p.waitForTimeout(1000);
 let navegacoes = 0;
 const contar = () => navegacoes++;
 p.on('framenavigated', contar);
 await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
 await p.waitForTimeout(4000);
 ok('não recarregou', navegacoes === 0, String(navegacoes));
 ok('continua no formulário',
    (await p.evaluate(() => document.querySelector('#view').dataset.tela)) === 'rapido',
    await p.evaluate(() => document.querySelector('#view').dataset.tela));
 ok('mas avisa, para quem quiser atualizar na hora', (await p.locator(FAIXA).count()) === 1);
 p.off('framenavigated', contar);

 console.log('\n=== Ao ENTRAR, código velho recarrega na hora e em silêncio ===');
 /* O ponto da rodada. Antes do commit carimbado, esta verificação comparava o
    versao.json do servidor com ele mesmo, e no login nunca acusava nada. Agora a
    pergunta é "o código que estou rodando é o que o servidor serve?".

    O cenário: as marcas são zeradas, para não haver nem pendente nem trava — assim o
    único motivo possível para a marca de recarregamento aparecer é o caminho do
    login. E a fila serve o commit novo UMA vez: na leitura seguinte o servidor volta a
    servir o commit do código, que é o que se observa quando o recarregamento traz de
    fato o código novo. */
 await p.evaluate(() => app.ir('home')); await p.waitForTimeout(600);
 servindo = COMMIT;
 fila = [TRES];
 await limparMarcas(p);
 await p.reload();
 await p.waitForTimeout(5000);
 ok('a marca de recarregamento é do commit novo',
    (await guardado(p, 'reg.versaoRecarregada')) === TRES,
    await guardado(p, 'reg.versaoRecarregada'));
 /* `mostrarAviso` é o único lugar que grava o pendente. Vazio significa que a faixa
    não apareceu em passada nenhuma: o recarregamento foi silencioso, como tem de ser
    para quem acabou de entrar e não tem nada a perder. */
 ok('e a faixa NÃO apareceu em momento nenhum',
    !(await guardado(p, 'reg.versaoPendente')), await guardado(p, 'reg.versaoPendente'));
 ok('nem está na tela agora', (await p.locator(FAIXA).count()) === 0);

 console.log('\n=== Em dia depois de aplicar: nada acontece ===');
 let depois = 0;
 p.on('framenavigated', () => depois++);
 await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
 await p.waitForTimeout(4000);
 ok('nenhum recarregamento a mais', depois === 0, String(depois));
 ok('e nenhuma faixa', (await p.locator(FAIXA).count()) === 0);

 console.log('\n=== A atualização acontece ENQUANTO se loga ===');
 /* O pedido: a verificação deixa de esperar o login. Com a tela de entrada à vista e
    nada digitado, o aparelho atrasado se atualiza sozinho antes de a pessoa começar. */
 await p.evaluate(() => app.sair()); await p.waitForTimeout(1200);
 /* O servidor serve o commit novo UMA vez, e depois volta ao do código: é o que se
    observa quando o recarregamento traz de fato o código novo. Servindo x4 sempre, a
    segunda passada veria o aparelho ainda atrasado e mostraria a faixa — e o teste
    acusaria um laço que não existe. */
 await limparMarcas(p);
 await p.evaluate(() => { localStorage.removeItem('reg.aparelho'); });
 servindo = COMMIT;
 fila = [COMMIT + 'x4'];
 const recarregouNoLogin = new Promise(r => p.once('framenavigated', () => r(true)));
 await p.reload();
 ok('a tela de entrada recarrega sozinha, sem ninguém ter entrado',
    await Promise.race([recarregouNoLogin, new Promise(r => setTimeout(r, 12000, false))]) === true);
 await p.waitForTimeout(3500);
 ok('e aplicou o commit novo',
    (await guardado(p, 'reg.versaoRecarregada')) === COMMIT + 'x4',
    await guardado(p, 'reg.versaoRecarregada'));
 ok('sem passar pela faixa', !(await guardado(p, 'reg.versaoPendente')),
    await guardado(p, 'reg.versaoPendente'));

 console.log('\n=== Mas não apaga o que a pessoa já digitou ===');
 /* Recarregar com o login e a senha meio digitados seria pior que o atraso. */
 servindo = COMMIT;
 await limparMarcas(p);
 await p.goto(BASE); await p.waitForTimeout(2000);
 await p.evaluate(() => app.ir('entrar')); await p.waitForTimeout(900);
 await p.fill('#f-login', 'carolina.mendes');
 await p.fill('#f-senha', 'uma senha a meio caminho');
 let navegou2 = 0;
 const contar2 = () => navegou2++;
 p.on('framenavigated', contar2);
 servindo = COMMIT + 'x5';
 await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
 await p.waitForTimeout(5000);
 ok('com texto digitado, NÃO recarrega', navegou2 === 0, String(navegou2));
 ok('e o que foi digitado continua lá',
    (await p.locator('#f-senha').inputValue()) === 'uma senha a meio caminho',
    await p.locator('#f-senha').inputValue());
 ok('mas avisa, para quem quiser atualizar na hora',
    (await p.locator(FAIXA).count()) === 1);
 p.off('framenavigated', contar2);

 ok('nenhum erro de JavaScript', errs.length === 0, errs.join(' | '));
 console.log(f.length ? `\n=== ${f.length} FALHARAM: ${f.join(', ')} ===` : '\n=== TUDO PASSOU ===');
 await b.close(); process.exit(f.length ? 1 : 0);
})();
