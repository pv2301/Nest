/* Escreve o carimbo desta publicação em DOIS arquivos, com o mesmo commit:

   - assets/versao.json, que o app busca para saber o que o servidor serve agora;
   - assets/js/versao-carimbada.mjs, que o app importa para saber o que ELE é.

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

/* O commit é o que já está gravado; o desta publicação só existe depois. A data é o
   que importa para saber se o aparelho está atualizado. */
let commit = '';
try { commit = execSync('git rev-parse --short HEAD', { cwd: path.join(AQUI, '..') })
  .toString().trim(); } catch {}

const agora = new Date();
const dois = n => String(n).padStart(2, '0');
const publicado = `${agora.getFullYear()}-${dois(agora.getMonth() + 1)}-${dois(agora.getDate())}` +
  `T${dois(agora.getHours())}:${dois(agora.getMinutes())}:${dois(agora.getSeconds())}`;

writeFileSync(destino, JSON.stringify({ publicado, commit }) + '\n');

/* O cabeçalho do módulo é preservado: ele explica por que o carimbo existe, e
   reescrever o arquivo inteiro a cada publicação apagaria essa explicação. Só as duas
   últimas linhas mudam. */
const antigo = readFileSync(destinoNoCodigo, 'utf8');
const cabecalho = antigo.slice(0, antigo.indexOf('export const COMMIT'));
writeFileSync(destinoNoCodigo,
  `${cabecalho}export const COMMIT = '${commit}';\nexport const PUBLICADO = '${publicado}';\n`);

console.log('carimbado:', publicado, commit);
console.log('  assets/versao.json');
console.log('  assets/js/versao-carimbada.mjs');
