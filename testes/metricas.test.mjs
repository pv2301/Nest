/* O tamanho da grade do "quando e onde", e os locais que ela mostra.

   Duas coisas que decidem se a tabela cabe na tela, e as duas são aritmética pura —
   então ficam aqui, sem navegador.

   A primeira nasceu de um pedido: a tela cheia tem de se dimensionar pela tela que
   abre. Tentei resolver só com CSS e não dá — `minmax(34px,1fr)` enche mas não tem
   teto, `minmax(34px,72px)` leva toda trilha ao teto. Daí a conta, e daí este teste:
   é ele que trava o piso, o teto e o "cabe ou rola". */

import { readFileSync } from 'node:fs';

/* metricas.js e vocabulario.js são módulos ES num package commonjs, então o Node não
   os importa pelo caminho — apontar para o `file://` de um .js o faz ler como
   CommonJS, e os exports nomeados somem.

   O rodeio: cada um vira um data URL, e o import relativo de metricas.js é trocado
   pelo data URL de vocabulario.js, aninhado. Mesma saída de cores.test.mjs e
   nomes.test.mjs; o dia em que isto incomodar, o arquivo vira .mjs como citacoes. */
const dataUrl = fonte => 'data:text/javascript;base64,' + Buffer.from(fonte).toString('base64');
const urlVoc = dataUrl(readFileSync(new URL('../assets/js/vocabulario.js', import.meta.url), 'utf8'));
const fonte = readFileSync(new URL('../assets/js/metricas.js', import.meta.url), 'utf8')
  .replace(/'\.\/vocabulario\.js'/g, JSON.stringify(urlVoc));
const M = await import(dataUrl(fonte));

let falhas = 0, total = 0;
const t = (nome, cond, extra) => {
  total++;
  if(cond) console.log('  OK ' + nome);
  else { falhas++; console.log('  XX ' + nome + (extra ? '\n       ' + extra : '')); }
};

/* As áreas úteis da tela cheia, medidas no navegador: `.hc-rol`, que é o retângulo
   onde a grade mora e o que esta conta recebe. Os quatro casos vêm de medir o painel
   aberto em quatro tamanhos de janela, com a demonstração carregada (coluna de nomes
   em 90px, de "Entrada / portaria").

   O fixture anterior guardava 899x368 e dizia "com o palco girado no retrato": a tela
   cheia girava a tabela, e não gira mais desde a rodada passada. Os números eram os de
   um layout que morreu, e as expectativas daqui estavam calibradas para ele — então
   mudaram com eles. */
const TELAS = {
  'telefone no retrato':  { largura: 392,  altura: 791  },   // janela 412x915
  'telefone na paisagem': { largura: 895,  altura: 288  },   // janela 915x412
  'tablet':               { largura: 800,  altura: 1056 },   // janela 820x1180
  'monitor':              { largura: 1420, altura: 776  }    // janela 1440x900
};
/* A largura da coluna de nomes vem medida do DOM — o grid a decide com
   `fit-content(26%)`. Aqui ela entra como número, que é o contrato da função: 96px é
   mais ou menos o que "Entrada / portaria" ocupa no telefone. */
const NOMES = 96;
const lado = (tela, horas, locais, nomes = NOMES) => {
  const a = TELAS[tela];
  return M.ladoDaCelula({ largura: a.largura, altura: a.altura, horas, locais,
    colunaNomes: nomes, linhaHoras: M.LINHA_HORAS });
};
/** A grade inteira cabe na área, ou vai rolar? A conta é a de montar a grade: a
    coluna de nomes e a linha das horas, mais `n` células com um vão cada. */
const cabe = (tela, horas, locais) => {
  const a = TELAS[tela], x = lado(tela, horas, locais);
  return NOMES + horas * (x + 3) <= a.largura + 1
      && M.LINHA_HORAS + locais * (x + 3) <= a.altura + 1;
};

console.log('\n=== A célula cresce com a tela ===');
/* Um dia escolar inteiro: é o caso que motivou a tela cheia. No cartão, 172px da
   tabela ficavam fora da tela. */
const dozeHoras = Object.keys(TELAS).map(k => lado(k, 12, 8));
t('cresce do telefone ao monitor',
  dozeHoras.every((x, i) => i === 0 || x >= dozeHoras[i - 1]),
  JSON.stringify(dozeHoras));
/* Medido: num telefone, 12 horas e 8 locais vão ao piso nas duas orientações, e a
   grade rola. Não é falha — é o que o piso existe para garantir: antes de encolher a
   célula até não se ler mais, a tabela passa a rolar. O que a tela cheia ganha do
   cartão neste caso é mostrar TODOS os locais, não caber tudo de uma vez. */
t('no telefone, um dia de 12h com 8 locais vai ao piso',
  lado('telefone no retrato', 12, 8) === M.CELULA_MIN
  && lado('telefone na paisagem', 12, 8) === M.CELULA_MIN,
  `${lado('telefone no retrato', 12, 8)} / ${lado('telefone na paisagem', 12, 8)}`);
t('e aí ela rola, em vez de espremer a célula',
  !cabe('telefone no retrato', 12, 8) && !cabe('telefone na paisagem', 12, 8));
/* Com período mais curto a célula sai do piso no próprio telefone. */
t('período mais curto já tira a célula do piso no telefone',
  lado('telefone no retrato', 6, 6) > M.CELULA_MIN,
  String(lado('telefone no retrato', 6, 6)));
t('no tablet é maior ainda', lado('tablet', 12, 8) > lado('telefone no retrato', 12, 8),
  lado('tablet', 12, 8) + ' vs ' + lado('telefone no retrato', 12, 8));
/* Virar o aparelho troca os dois eixos, e com dia curto a paisagem ganha: a altura
   deixa de ser o gargalo e a largura sobra. */
t('virar o aparelho dá célula maior com dia curto',
  lado('telefone na paisagem', 6, 4) > lado('telefone no retrato', 6, 4),
  lado('telefone na paisagem', 6, 4) + ' vs ' + lado('telefone no retrato', 6, 4));

console.log('\n=== O piso: encolher menos que isto não se lê ===');
t('dia de 14h e 10 locais num telefone vai ao piso',
  lado('telefone no retrato', 14, 10) === M.CELULA_MIN,
  String(lado('telefone no retrato', 14, 10)));
t('nunca abaixo do piso, nem no absurdo',
  M.ladoDaCelula({ largura: 100, altura: 100, horas: 24, locais: 30 }) === M.CELULA_MIN);

console.log('\n=== O teto: acima disto é quadrado vazio ===');
/* Sem teto, 6 horas e 3 locais num monitor davam 192x212px. */
t('período curto num monitor para no teto',
  lado('monitor', 6, 3) === M.CELULA_MAX, String(lado('monitor', 6, 3)));
t('e no telefone também, quando sobra espaço',
  lado('telefone no retrato', 3, 2) === M.CELULA_MAX,
  String(lado('telefone no retrato', 3, 2)));
t('nunca acima do teto',
  M.ladoDaCelula({ largura: 9000, altura: 9000, horas: 1, locais: 1 }) === M.CELULA_MAX);

console.log('\n=== A célula é quadrada, e manda o eixo mais apertado ===');
/* Muita hora e pouco local: a largura é que limita. Pouca hora e muito local: a
   altura. Quem decide é o menor dos dois, senão a grade estoura num dos eixos. */
t('com muitas horas manda a largura',
  M.ladoDaCelula({ largura: 400, altura: 4000, horas: 10, locais: 2, colunaNomes: 100 }) < 40);
t('com muitos locais manda a altura',
  M.ladoDaCelula({ largura: 4000, altura: 400, horas: 2, locais: 10, colunaNomes: 100 }) < 40);

console.log('\n=== Uma coluna de nomes mais larga aperta as células ===');
/* Quem decide a largura dela é o grid, com `fit-content(26%)`; o que esta função
   precisa garantir é que o espaço tomado por ela saia do espaço das células. */
/* Só onde a LARGURA é o gargalo. Onde a altura aperta, o nome comprido não muda nada —
   foi o que o primeiro teste pegou. Na paisagem, com muitas horas e poucos locais, a
   largura é que manda, e é lá que a coluna de nomes conta. */
t('onde a largura é que aperta, nome comprido deixa a célula menor',
  lado('telefone na paisagem', 15, 3, 220) < lado('telefone na paisagem', 15, 3, 60),
  lado('telefone na paisagem', 15, 3, 220) + ' vs ' + lado('telefone na paisagem', 15, 3, 60));
t('onde a altura é que aperta, a coluna de nomes não muda a célula',
  lado('tablet', 6, 12, 220) === lado('tablet', 6, 12, 60),
  lado('tablet', 6, 12, 220) + ' vs ' + lado('tablet', 6, 12, 60));
t('e nem assim abaixo do piso',
  lado('telefone no retrato', 16, 10, 240) === M.CELULA_MIN);

console.log('\n=== Bordas ===');
t('zero hora não divide por zero',
  Number.isFinite(M.ladoDaCelula({ largura: 400, altura: 400, horas: 0, locais: 0 })));
t('sem argumento nenhum devolve o piso',
  M.ladoDaCelula({}) === M.CELULA_MIN);

console.log('\n=== Todos os locais, quando há espaço ===');
/* O cartão corta nos 6 locais com mais registros, por falta de espaço. A tela cheia
   chama a MESMA função sem limite — é o parâmetro que já existia. */
const reg = (local, hora) => ({ local, quandoISO: new Date(2026, 10, 10, hora).toISOString(),
  envolvidos: [] });
const ocs = ['Pátio externo', 'Sala de aula', 'Refeitório', 'Parque de areia',
             'Corredor', 'Banheiro', 'Quadra', 'Entrada / portaria']
  .map((l, i) => reg(l, 8 + i));
t('o cartão mostra 6', M.agregaPorHoraLocal(ocs).linhas.length === 6,
  String(M.agregaPorHoraLocal(ocs).linhas.length));
t('a tela cheia mostra todos', M.agregaPorHoraLocal(ocs, Infinity).linhas.length === 8,
  String(M.agregaPorHoraLocal(ocs, Infinity).linhas.length));
t('e as horas são as mesmas nos dois',
  M.agregaPorHoraLocal(ocs).horas.join() === M.agregaPorHoraLocal(ocs, Infinity).horas.join());

console.log('\n=== Qual dos dois horários decide o eixo da tabela ===');
/* `quandoISO` é quando o fato aconteceu, informado por quem registrou; `criadoEm` é
   quando o registro foi lançado. A tabela tem de plotar o primeiro: a Miss lança no fim
   do turno, que é quando dá, e um mapa de calor do horário do PREENCHIMENTO não
   responde a pergunta nenhuma.

   É `quandoDe` que decide, e os dois sentidos ficam travados aqui. */
const dezEDezessete = { quandoISO:new Date(2026, 10, 10, 10, 20).toISOString(),
                        criadoEm: new Date(2026, 10, 10, 17,  5).toISOString() };
t('com os dois, vale a hora do ocorrido', M.quandoDe(dezEDezessete).getHours() === 10,
  String(M.quandoDe(dezEDezessete).getHours()));
t('e a tabela põe o registro às 10h',
  M.agregaPorHoraLocal([{ ...dezEDezessete, local:'Pátio externo' }]).horas.join() === '10');
/* Registro antigo, de antes de o campo existir: cair em `criadoEm` é melhor que
   desaparecer da tabela. */
const soLancamento = { criadoEm: new Date(2026, 10, 10, 17, 5).toISOString() };
t('sem a hora do ocorrido, cai na do lançamento',
  M.quandoDe(soLancamento).getHours() === 17, String(M.quandoDe(soLancamento).getHours()));
t('sem nenhum dos dois, não entra na tabela',
  M.quandoDe({}) === null && M.agregaPorHoraLocal([{}, {}]).total === 0);
t('data inválida não passa por data',
  M.quandoDe({ quandoISO:'ontem de manhã', criadoEm:soLancamento.criadoEm }).getHours() === 17);

console.log('\n=== O que o modo rápido fazia com a mesma tarde ===');
/* Os MESMOS vinte registros, gravados de dois jeitos. Com o que o formulário pergunta
   hoje, cada um leva o seu local e a sua hora. Com os padrões que o modo rápido usava —
   local vazio e a hora do envio —, os vinte viram uma célula só.

   Não é a tabela que fica pobre: ela passa a afirmar que tudo aconteceu num lugar
   chamado "Não informado", todo dia à mesma hora. Este caso fica aqui como medida do
   que estava em jogo. */
const LOCAIS_TARDE = ['Pátio externo', 'Sala de aula', 'Refeitório', 'Parque de areia', 'Corredor'];
const comPergunta = [], semPergunta = [];
const envio = new Date(2026, 10, 10, 17, 5);
for(let i = 0; i < 20; i++){
  const hora = 8 + (i % 9);
  const local = LOCAIS_TARDE[i % LOCAIS_TARDE.length];
  comPergunta.push({ local, quandoISO:new Date(2026, 10, 10, hora, 10).toISOString(),
                     criadoEm: envio.toISOString() });
  /* O que `app.iniciar` gravava sem perguntar: local vazio, e quandoISO = agora. */
  semPergunta.push({ local:'', quandoISO: envio.toISOString(), criadoEm: envio.toISOString() });
}
const g1 = M.agregaPorHoraLocal(comPergunta, Infinity);
const g2 = M.agregaPorHoraLocal(semPergunta, Infinity);
t('perguntando: nove colunas de hora', g1.horas.length === 9, JSON.stringify(g1.horas));
t('perguntando: cinco locais reais', g1.linhas.length === 5,
  JSON.stringify(g1.linhas.map(l => l.local)));
t('sem perguntar: uma coluna só', g2.horas.length === 1, JSON.stringify(g2.horas));
t('sem perguntar: uma linha, chamada "Não informado"',
  g2.linhas.length === 1 && g2.linhas[0].local === 'Não informado',
  JSON.stringify(g2.linhas.map(l => l.local)));
t('sem perguntar: os vinte numa célula',
  g2.max === 20 && g2.linhas[0].celulas[0] === 20, JSON.stringify(g2.linhas[0]));
t('e os dois somam os mesmos vinte registros',
  g1.total === 20 && g2.total === 20, `${g1.total} / ${g2.total}`);

console.log(falhas
  ? `\n=== ${falhas} de ${total} FALHARAM ===`
  : `\n=== ${total} TESTES DE MÉTRICAS PASSARAM ===`);
process.exit(falhas ? 1 : 0);
