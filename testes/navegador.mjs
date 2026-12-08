/* Roda as suítes de navegador, cada uma contra um servidor recém-iniciado.

   O servidor local guarda o banco em memória: reaproveitá-lo entre suítes faria a
   segunda encontrar a escola já configurada e falhar na primeira linha. Aqui cada
   suíte ganha o seu, numa porta própria, e ele morre no fim. É essa independência —
   porta própria, banco próprio — que permite rodá-las em paralelo sem combinar nada.

   Uso:
     npm run test:navegador                  todas, em paralelo
     npm run test:navegador -- relatorio     só as que casam com "relatorio"
     npm run test:navegador -- dobra portao  várias, por pedaço do nome
     PARALELO=1 npm run test:navegador       uma de cada vez (para depurar)

   Rodar dirigido é para o ciclo de conserto; antes de publicar, roda tudo.

   O Playwright não é dependência do projeto de propósito: baixa um navegador inteiro,
   e quem só quer rodar `npm test` não precisa dele. Para estas suítes:

     npm i -D playwright && npx playwright install chromium
*/

import { spawn } from 'node:child_process';
import os from 'node:os';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const SUITES = ['navegador-busca.mjs', 'navegador-relatorio.mjs', 'navegador-registro.mjs',
                'navegador-visao.mjs', 'navegador-perfil.mjs', 'navegador-puxar.mjs',
                'navegador-toque.mjs', 'navegador-envio.mjs', 'navegador-auditoria.mjs',
                'navegador-recuperar.mjs', 'navegador-papel.mjs', 'navegador-citacoes.mjs',
                'navegador-tabela.mjs', 'navegador-navegacao.mjs',
                'navegador-versao.mjs', 'navegador-portao.mjs',
                'navegador-devolucao.mjs',
                'navegador-dobra.mjs',
                'navegador-biometria.mjs',
                'navegador-varredura.mjs',
                'navegador-vocabulario.mjs'];

try {
  createRequire(import.meta.url)('playwright');
} catch {
  console.error('\nO Playwright não está instalado. Para rodar as suítes de navegador:\n' +
                '  npm i -D playwright && npx playwright install chromium\n');
  process.exit(1);
}

const esperar = ms => new Promise(r => setTimeout(r, ms));

async function noAr(base, tentativas = 40){
  for(let i = 0; i < tentativas; i++){
    try {
      const r = await fetch(base, { signal: AbortSignal.timeout(1000) });
      if(r.ok) return true;
    } catch {}
    await esperar(250);
  }
  return false;
}

/* ---------- quais suítes ----------
   Sem argumento, todas. Com argumentos, as que contêm qualquer um deles no nome — o
   que deixa escrever "relatorio" em vez de "navegador-relatorio.mjs". Um pedaço que
   não casa com nada é erro, e não silêncio: pior que rodar demais é achar que rodou. */
const pedidos = process.argv.slice(2).filter(a => !a.startsWith('-'));
const escolhidas = pedidos.length
  ? SUITES.filter(s => pedidos.some(p => s.includes(p)))
  : SUITES;

if(pedidos.length){
  const orfaos = pedidos.filter(p => !SUITES.some(s => s.includes(p)));
  if(orfaos.length){
    console.error(`\nNenhuma suíte casa com: ${orfaos.join(', ')}`);
    console.error('Disponíveis:\n  ' + SUITES.map(s => s.replace(/^navegador-|\.mjs$/g, '')).join('\n  '));
    process.exit(1);
  }
  console.log(`Rodando ${escolhidas.length} de ${SUITES.length}: ` +
    escolhidas.map(s => s.replace(/^navegador-|\.mjs$/g, '')).join(', '));
}

/* ---------- quantas de cada vez ----------
   Cada suíte usa um Chromium e um servidor Node, então o limite é o número de núcleos.
   Deixo um de folga: com todos ocupados, as esperas das próprias suítes começam a
   estourar por falta de CPU e aparecem falhas que não são do app. PARALELO=1 volta ao
   comportamento antigo, uma de cada vez, que é o que se quer ao depurar. */
const NUCLEOS = os.availableParallelism ? os.availableParallelism() : os.cpus().length;
const LARGURA = Math.max(1, Math.min(
  Number(process.env.PARALELO) || Math.max(1, NUCLEOS - 1),
  escolhidas.length));

/* Em paralelo a saída de várias suítes se misturaria e ficaria ilegível. Cada uma
   escreve no seu buffer e o bloco inteiro sai de uma vez, na ordem da lista. */
async function rodar(suite, porta){
  const comecou = Date.now();
  const base = `http://localhost:${porta}/`;
  const servidor = spawn(process.execPath, [path.join(AQUI, 'servidor-local.mjs'), String(porta)],
    { stdio:'ignore' });
  let saida = '';
  try {
    if(!await noAr(base))
      return { suite, ok:false, seg:0, saida:`  servidor local não subiu na porta ${porta}\n` };
    const r = spawn(process.execPath, [path.join(AQUI, suite)],
      { env:{ ...process.env, BASE_TESTE: base } });
    r.stdout.on('data', d => { saida += d; });
    r.stderr.on('data', d => { saida += d; });
    const codigo = await new Promise(res => r.on('close', res));
    return { suite, ok: codigo === 0, saida, seg: Math.round((Date.now() - comecou) / 1000) };
  } finally {
    servidor.kill();
  }
}

const comeco = Date.now();
let falhou = false;
const porta0 = Number(process.env.PORTA_BASE || 8300);
const fila = escolhidas.map((suite, i) => ({ suite, porta: porta0 + 1 + i }));
const prontas = new Map();
let proxima = 0;

/* Duas saídas, de propósito.

   Os BLOCOS saem na ordem da lista, não na de término: assim o registro de duas corridas
   dá para comparar linha a linha. Mas isso sozinho deixava a tela muda no começo — nada
   aparecia até a PRIMEIRA da lista terminar, mesmo com outras já prontas.

   Por isso cada suíte também anuncia o seu fim na hora, numa linha só, com o tempo dela.
   São vinte linhas a mais e acabou a sensação de travado. */
let aImprimir = 0;
const imprimirOQuePuder = () => {
  while(prontas.has(aImprimir)){
    const r = prontas.get(aImprimir);
    console.log(`\n────────── ${r.suite} ──────────`);
    process.stdout.write(r.saida);
    if(!r.ok) falhou = true;
    prontas.delete(aImprimir);
    aImprimir++;
  }
};

async function trabalhador(){
  while(proxima < fila.length){
    const i = proxima++;
    const { suite, porta } = fila[i];
    const r = await rodar(suite, porta);
    console.log(`  ${r.ok ? '✓' : '✗'} ${suite.replace(/^navegador-|\.mjs$/g, '').padEnd(14)} ${r.seg}s`);
    prontas.set(i, r);
    imprimirOQuePuder();
  }
}

console.log(`(${LARGURA} de cada vez, ${NUCLEOS} núcleos)`);
await Promise.all(Array.from({ length: LARGURA }, trabalhador));
imprimirOQuePuder();

const seg = Math.round((Date.now() - comeco) / 1000);
console.log(`\n${escolhidas.length} suíte(s) em ${Math.floor(seg/60)}min ${seg%60}s` +
  ` (${LARGURA} de cada vez)`);
console.log(falhou ? '*** HOUVE FALHAS NO NAVEGADOR ***' : '*** NAVEGADOR: TUDO PASSOU ***');
process.exit(falhou ? 1 : 0);
