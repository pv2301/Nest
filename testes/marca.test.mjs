/* O selo da escola, que é também o símbolo de carregamento do app.

   Duas coisas que só se verificam aqui, sem navegador:

   - cada anel sai dentro do seu `<g>`. É o que permite girar sem apagar o
     `transform="rotate(...)"` que desencontra as aberturas — e é exatamente a
     armadilha que deixou a roda do puxar passar anos sem girar;
   - o `<svg>` escrito à mão dentro do index.html é o mesmo que `selo('girando')`
     gera. Aquela cópia existe porque a primeira pintura acontece antes de qualquer
     módulo carregar, e numa rede ruim é o único quadro que a pessoa vê por segundos.
     Sendo a única cópia fora de util.js, ela precisa de quem a vigie. */

import { readFileSync } from 'node:fs';

/* util.js é módulo ES num package commonjs: o Node não o importa pelo caminho. Vira um
   data URL, com os imports relativos trocados por URLs absolutas — mesma saída das
   outras suítes que leem um .js. */
const abs = n => new URL('../assets/js/' + n, import.meta.url).href;
const fonte = readFileSync(new URL('../assets/js/util.js', import.meta.url), 'utf8')
  .replace(/'\.\/citacoes\.mjs'/g, JSON.stringify(abs('citacoes.mjs')))
  .replace(/'\.\/nomes\.mjs'/g, JSON.stringify(abs('nomes.mjs')));
const U = await import('data:text/javascript;base64,' + Buffer.from(fonte).toString('base64'));

let falhas = 0, total = 0;
const t = (nome, cond, extra) => {
  total++;
  if(cond) console.log('  OK ' + nome);
  else { falhas++; console.log('  XX ' + nome + (extra ? '\n       ' + extra : '')); }
};

const parado = U.selo();
const girando = U.selo('girando');

console.log('\n=== Cada anel no seu invólucro ===');
t('são quatro anéis', (parado.match(/<g class="an\d"/g) || []).length === 4,
  JSON.stringify(parado.match(/<g class="an\d"/g)));
t('numerados de an0 a an3',
  ['an0','an1','an2','an3'].every(c => parado.includes(`<g class="${c}">`)));
/* O ângulo de cada anel é o que desencontra as aberturas. Ele vive no `transform` do
   círculo; a animação vive no `<g>`. Se um dia alguém animar o círculo, este teste não
   pega — mas o de navegador, que mede a rotação de verdade, pega. */
t('o ângulo de cada anel continua no círculo, não no invólucro',
  (parado.match(/<circle [^>]*transform="rotate\(/g) || []).length === 4);
t('o miolo não tem invólucro: ele não gira',
  /<circle cx="20" cy="20" r="7.6" fill="var\(--mint\)"\/>/.test(parado));

console.log('\n=== O gancho do giro ===');
t('parado não traz a classe girando', !/class="seal girando"/.test(parado));
t('girando traz', /class="seal girando"/.test(girando));
t('e o desenho é o mesmo nos dois',
  parado.replace('class="seal"', 'class="seal girando"') === girando);

console.log('\n=== O rótulo de controle ocupado ===');
const rotulo = U.ocupado('Entrando…');
t('leva o selo girando antes do texto',
  rotulo.startsWith('<svg class="seal girando"') && rotulo.endsWith('Entrando…'),
  rotulo.slice(0, 40) + ' … ' + rotulo.slice(-20));
t('e escapa o texto', U.ocupado('a & b').endsWith('a &amp; b'), U.ocupado('a & b').slice(-12));

console.log('\n=== A cópia do index.html não pode divergir ===');
/* A primeira pintura não pode depender de módulo nenhum, então o svg está escrito à
   mão lá. Se os anéis mudarem em util.js e não lá, a tela de carregamento passa a
   mostrar uma marca que não é mais a da escola — em silêncio. */
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const norm = x => String(x).replace(/\s+/g, ' ').trim();
t('o svg escrito à mão é igual ao que selo("girando") gera',
  norm(html).includes(norm(girando)),
  'esperado: ' + norm(girando).slice(0, 120) + '…');
t('e ele está dentro do estado de carregando',
  /class="empty carregando"/.test(html));
/* O indicador do puxar é desenhado por puxar.js: o index.html guarda só o lugar. */
t('o puxar ficou sem desenho próprio no html',
  /<div id="puxar" class="puxar" aria-hidden="true"><\/div>/.test(html),
  (html.match(/<div id="puxar"[^>]*>[^\n]*/) || [''])[0]);

console.log(falhas
  ? `\n=== ${falhas} de ${total} FALHARAM ===`
  : `\n=== ${total} TESTES DA MARCA PASSARAM ===`);
process.exit(falhas ? 1 : 0);
