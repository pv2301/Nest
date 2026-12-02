/* Quando avisar que há versão nova publicada, e quando aplicá-la sozinho.

   Por que .mjs e não .js: as decisões daqui são testadas sem navegador, e um .js deste
   projeto é módulo ES que o Node não importa pelo caminho — mesma razão de regras.mjs,
   nomes.mjs e citacoes.mjs. Sem import nenhum, de propósito: quem mexe no DOM é
   app.js, e quem decide é este arquivo.

   Não há service worker neste projeto, e index.html, config.js, os js, os css e
   versao.json saem com `no-cache` em vercel.json — guardados, mas revalidados. Então
   recarregar a página traz código novo de verdade. "Atualizar em segundo plano", aqui,
   quer dizer buscar os arquivos antes de recarregar, para o recarregamento ser
   imediato; não é troca a quente, que exigiria um service worker e, com ele, uma
   decisão de cache offline que num app de dado de criança é decisão de privacidade. */

/** Quantos segundos o aviso fica na tela. */
export const SEGUNDOS_AVISO = 30;

/** Guardados neste aparelho: o commit que já foi anunciado e ainda não foi aplicado, e
    o commit por causa do qual a página já recarregou uma vez. */
export const CHAVE_PENDENTE = 'reg.versaoPendente';
export const CHAVE_RECARREGADO = 'reg.versaoRecarregada';

export const commitDe = v => String((v && v.commit) || '').trim();

/** O servidor serve uma versão diferente da que está rodando?

    Compara o commit, não a data: a data de publicação muda a cada carimbo, inclusive
    quando o commit é o mesmo, e avisar por isso mandaria a pessoa recarregar para
    receber exatamente o que ela já tem. */
export function versaoNova(carregada, servidor){
  const a = commitDe(carregada), b = commitDe(servidor);
  return !!a && !!b && a !== b;
}

/** O que fazer agora: `'nada'`, `'avisar'` ou `'recarregar'`.

    Uma função e três saídas, em vez de um booleano por pergunta: assim não existe
    estado em que duas respostas discordem.

    - `noLogin`: a pessoa acabou de entrar e não digitou nada, então código velho é
      recarregado na hora, sem aviso. É o que faz valer "ao entrar, sempre a última
      versão". Fora do login a faixa aparece primeiro, porque ali há uma tela em uso.
    - `jaRecarregado` é a trava de laço: se já recarreguei por este commit e ele ainda
      não é o que roda, o recarregamento não trouxe código novo — publicação revertida,
      cache teimoso. Recarregar de novo seria para sempre; aí só avisa, e quem toca
      decide.
    - `formularioAberto` segura o recarregamento: o rascunho é gravado a cada
      redesenho, mas digitar não redesenha, e recarregar no meio de uma frase perderia
      a última coisa escrita. Já perdemos texto assim nesta base.
    - `pendente` é o commit cuja faixa já apareceu e não foi atendida: na vez seguinte
      ele é aplicado mesmo fora do login. */
export function decidirAtualizacao({ carregada, servidor, pendente, jaRecarregado,
                                     formularioAberto = false, noLogin = false } = {}){
  if(!versaoNova(carregada, servidor)) return 'nada';
  const novo = commitDe(servidor);
  if(String(jaRecarregado || '').trim() === novo) return 'avisar';
  if(formularioAberto) return 'avisar';
  if(noLogin) return 'recarregar';
  if(String(pendente || '').trim() === novo) return 'recarregar';
  return 'avisar';
}

/** Tudo o que o app carrega, para ser buscado de novo antes do recarregamento.

    A lista é escrita à mão porque não há etapa de compilação neste projeto que a
    gere — e justamente por isso ela apodreceria em silêncio a cada módulo novo. Um
    teste de nó compara esta lista com o que existe em assets/js: módulo novo fora
    daqui reprova a suíte. */
export const ARQUIVOS_DO_APP = [
  'index.html',
  'config.js',
  'manifest.webmanifest',
  'assets/css/app.css',
  'assets/js/app.js',
  'assets/js/atualizacao.mjs',
  'assets/js/biometria.js',
  'assets/js/citacoes.mjs',
  'assets/js/core.js',
  'assets/js/demonstracao.js',
  'assets/js/destaques.js',
  'assets/js/escolha.js',
  'assets/js/metricas.js',
  'assets/js/nomes.mjs',
  'assets/js/puxar.js',
  'assets/js/regras.mjs',
  'assets/js/store.js',
  'assets/js/telas-auditoria.js',
  'assets/js/telas-auth.js',
  'assets/js/telas-calendario.js',
  'assets/js/telas-comum.js',
  'assets/js/telas-detalhe.js',
  'assets/js/telas-formulario.js',
  'assets/js/telas-gestao.js',
  'assets/js/telas-inicio.js',
  'assets/js/telas-relatorio.js',
  'assets/js/telas-visao.js',
  'assets/js/util.js',
  'assets/js/versao-carimbada.mjs',
  'assets/js/vocabulario.js'
];
