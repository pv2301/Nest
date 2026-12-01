/* Escreve o carimbo desta publicação em TRÊS arquivos, com o mesmo número e o mesmo
   commit:

   - package.json, que é onde o número da versão mora;
   - assets/versao.json, que o app busca para saber o que o servidor serve agora;
   - assets/js/versao-carimbada.mjs, que o app importa para saber o que ELE é.

   O número sobe sozinho no patch a cada publicação: v0.1.0, v0.1.1, v0.1.2… Quando a
   mudança for grande o bastante, o minor ou o major sobem à mão no package.json e a
   publicação seguinte continua dali. Assim ninguém precisa decidir nada no caminho
   normal, e publicar duas vezes com o mesmo número deixa de ser possível.

   O número é para gente ler. QUEM COMPARA é o commit: dois builds podem levar o mesmo
   número se alguém editar o package.json à mão sem publicar, e o commit não mente.

   Os dois, e não só o primeiro, porque com um só a comparação era do servidor consigo
   mesmo: a versão "em uso" vinha de buscar o versao.json no boot, então era sempre
   igual à do servidor, e um aparelho rodando js velho do cache não era detectável.
   Carimbado dentro do código, o commit viaja com ele.

   Roda à mão, antes de publicar — `npm run versao`. Não há etapa de compilação neste
   projeto, e inventar uma só para isto seria pagar caro por um carimbo. */

import { execSync } from 'node:child_process';
import { writeFileSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const destino = path.join(AQUI, '..', 'assets', 'versao.json');
const destinoNoCodigo = path.join(AQUI, '..', 'assets', 'js', 'versao-carimbada.mjs');
const destinoPacote = path.join(AQUI, '..', 'package.json');

/* Sobe o patch. Só os três números, e nada de sufixos: um "0.1.2-beta" aqui viraria
   NaN e o carimbo sairia quebrado em silêncio. */
function proximaVersao(atual){
  const p = String(atual || '').split('.').map(Number);
  if(p.length !== 3 || p.some(n => !Number.isInteger(n) || n < 0))
    throw new Error(`versão inesperada no package.json: ${JSON.stringify(atual)}`);
  return `${p[0]}.${p[1]}.${p[2] + 1}`;
}

const pacote = JSON.parse(readFileSync(destinoPacote, 'utf8'));
const versao = proximaVersao(pacote.version);

/* O commit é o que já está gravado; o desta publicação só existe depois. A data é o
   que importa para saber se o aparelho está atualizado. */
let commit = '';
try { commit = execSync('git rev-parse --short HEAD', { cwd: path.join(AQUI, '..') })
  .toString().trim(); } catch {}

const agora = new Date();
const dois = n => String(n).padStart(2, '0');
const publicado = `${agora.getFullYear()}-${dois(agora.getMonth() + 1)}-${dois(agora.getDate())}` +
  `T${dois(agora.getHours())}:${dois(agora.getMinutes())}:${dois(agora.getSeconds())}`;

/* O package.json é reescrito preservando o resto: só a linha da versão muda. */
writeFileSync(destinoPacote,
  readFileSync(destinoPacote, 'utf8')
    .replace(`"version": ${JSON.stringify(pacote.version)}`, `"version": ${JSON.stringify(versao)}`));

writeFileSync(destino, JSON.stringify({ publicado, commit, versao }) + '\n');

/* O cabeçalho do módulo é preservado: ele explica por que o carimbo existe, e
   reescrever o arquivo inteiro a cada publicação apagaria essa explicação. Só as duas
   últimas linhas mudam. */
const antigo = readFileSync(destinoNoCodigo, 'utf8');
const cabecalho = antigo.slice(0, antigo.indexOf('export const VERSAO'));
writeFileSync(destinoNoCodigo,
  `${cabecalho}export const VERSAO = '${versao}';\n`
  + `export const COMMIT = '${commit}';\nexport const PUBLICADO = '${publicado}';\n`);

console.log(`carimbado: v${versao} · ${publicado} · ${commit}`);
console.log('  package.json');
console.log('  assets/versao.json');
console.log('  assets/js/versao-carimbada.mjs');
