/* Quando avisar que há versão nova, e quando aplicá-la sozinho.

   Decisão pura: entra o que está rodando, o que o servidor serve e o que ficou
   guardado no aparelho; sai avisar, recarregar ou não fazer nada. Por isso roda aqui,
   sem navegador. O que o navegador faz com a resposta — desenhar a faixa, esperar
   trinta segundos, recarregar — está na suíte de navegador.

   A lista de arquivos do app também é conferida aqui: ela é escrita à mão, porque não
   há etapa de compilação neste projeto que a gere, e sem este teste um módulo novo
   ficaria fora dela em silêncio. */

import { readdirSync, existsSync, readFileSync } from 'node:fs';
import { versaoNova, decidirAtualizacao, commitDe, SEGUNDOS_AVISO,
         CHAVE_PENDENTE, CHAVE_RECARREGADO, ARQUIVOS_DO_APP }
  from '../assets/js/atualizacao.mjs';
import { VERSAO, COMMIT, PUBLICADO } from '../assets/js/versao-carimbada.mjs';

let falhas = 0, total = 0;
const t = (nome, cond, extra) => {
  total++;
  if(cond) console.log('  OK ' + nome);
  else { falhas++; console.log('  XX ' + nome + (extra ? '\n       ' + extra : '')); }
};

const v = commit => ({ commit, publicado:'2026-11-30T12:00:00' });

console.log('\n=== Há versão nova? ===');
t('commit diferente é versão nova', versaoNova(v('aaa1111'), v('bbb2222')));
t('mesmo commit não é', !versaoNova(v('aaa1111'), v('aaa1111')));
/* O carimbo roda a cada publicação e muda a data mesmo quando o commit é o mesmo —
   avisar por isso mandaria a pessoa recarregar para receber o que ela já tem. */
t('só a data de publicação mudando NÃO é versão nova',
  !versaoNova({ commit:'aaa1111', publicado:'2026-11-01T08:00:00' },
              { commit:'aaa1111', publicado:'2026-11-30T19:00:00' }));
t('sem o arquivo do servidor, não avisa', !versaoNova(v('aaa1111'), null));
t('sem versão lida no boot, não avisa', !versaoNova(null, v('bbb2222')));
t('commit vazio não conta', !versaoNova(v(''), v('bbb2222')));
t('espaço em volta não cria diferença', !versaoNova(v(' aaa1111 '), v('aaa1111')));

console.log('\n=== No login, código velho recarrega na hora ===');
/* O que a comparação agora enxerga: o commit do CÓDIGO contra o que o servidor serve.
   Antes isto era o servidor contra ele mesmo, e no login dava sempre igual. */
const noLogin = x => decidirAtualizacao({ carregada:v('aaa1111'), servidor:v('bbb2222'),
  pendente:'', jaRecarregado:'', formularioAberto:false, noLogin:true, ...x });

t('código velho no login: recarrega, sem passar pela faixa',
  noLogin({}) === 'recarregar', noLogin({}));
t('código em dia no login: nada a fazer',
  noLogin({ carregada:v('bbb2222') }) === 'nada', noLogin({ carregada:v('bbb2222') }));
t('sem o arquivo do servidor, nada a fazer',
  noLogin({ servidor:null }) === 'nada', noLogin({ servidor:null }));

console.log('\n=== Fora do login, a faixa vem primeiro ===');
const naAba = x => decidirAtualizacao({ carregada:v('aaa1111'), servidor:v('bbb2222'),
  pendente:'', jaRecarregado:'', formularioAberto:false, noLogin:false, ...x });

t('primeira vez: avisa', naAba({}) === 'avisar', naAba({}));
t('avisado antes e não atendido: aplica', naAba({ pendente:'bbb2222' }) === 'recarregar',
  naAba({ pendente:'bbb2222' }));
/* Publicaram outra coisa entre o aviso e agora: essa outra coisa ainda não foi
   anunciada a ninguém, então ela também passa pelo aviso. */
t('o pendente não é mais o que o servidor serve: avisa de novo',
  naAba({ pendente:'bbb2222', servidor:v('ccc3333') }) === 'avisar',
  naAba({ pendente:'bbb2222', servidor:v('ccc3333') }));

console.log('\n=== A trava de laço ===');
/* Recarreguei por este commit e ele ainda não é o que roda: o recarregamento não
   trouxe código novo. Recarregar de novo seria para sempre — avisa, e quem toca
   decide. */
t('o commit por que já recarreguei não recarrega de novo, nem no login',
  noLogin({ jaRecarregado:'bbb2222' }) === 'avisar', noLogin({ jaRecarregado:'bbb2222' }));
t('mas um commit ainda mais novo recarrega',
  noLogin({ servidor:v('ccc3333'), jaRecarregado:'bbb2222' }) === 'recarregar');

console.log('\n=== O formulário em preenchimento segura o recarregamento ===');
/* O rascunho é gravado a cada redesenho, mas digitar não redesenha: recarregar no meio
   de uma frase perderia a última coisa escrita. */
t('com registro aberto, avisa em vez de recarregar',
  naAba({ pendente:'bbb2222', formularioAberto:true }) === 'avisar');
t('e nem o login recarrega com formulário aberto',
  noLogin({ formularioAberto:true }) === 'avisar');
t('fechado o formulário, recarrega', noLogin({ formularioAberto:false }) === 'recarregar');

console.log('\n=== Contrato com o resto do app ===');
t('o aviso fica 30 segundos', SEGUNDOS_AVISO === 30, String(SEGUNDOS_AVISO));
t('as duas chaves são distintas e dizem a que vêm',
  CHAVE_PENDENTE !== CHAVE_RECARREGADO
  && /versao/i.test(CHAVE_PENDENTE) && /versao/i.test(CHAVE_RECARREGADO),
  CHAVE_PENDENTE + ' / ' + CHAVE_RECARREGADO);

console.log('\n=== O carimbo tem de estar nos dois lugares ===');
/* `npm run versao` escreve os dois arquivos com o mesmo commit. Se um dia alguém
   editar um à mão, ou o carimbador escrever só um, a comparação volta a ser do
   servidor consigo mesmo — e nenhum aparelho atrasado será detectado. Este teste é o
   que impede isso de passar em silêncio. */
const servido = JSON.parse(readFileSync(new URL('../assets/versao.json', import.meta.url), 'utf8'));
t('o commit carimbado no código é o mesmo do versao.json',
  COMMIT === servido.commit, `código ${COMMIT} vs servidor ${servido.commit}`);
t('e a data de publicação também',
  PUBLICADO === servido.publicado, `código ${PUBLICADO} vs servidor ${servido.publicado}`);
t('o carimbo do código não está vazio', !!COMMIT && !!PUBLICADO,
  JSON.stringify({ COMMIT, PUBLICADO }));

/* O número é o terceiro carimbo, e mora em três arquivos. `npm run versao` escreve os
   três; quem editar um à mão faz a tela mostrar um número que não corresponde ao
   código no ar. */
const pacote = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
t('o número da versão é o mesmo nos três arquivos',
  VERSAO === servido.versao && VERSAO === pacote.version,
  `código ${VERSAO} · servidor ${servido.versao} · package ${pacote.version}`);
t('e tem a forma de três números',
  /^\d+\.\d+\.\d+$/.test(VERSAO || ''), String(VERSAO));
/* O número é para gente; quem decide se há versão nova é o commit. Dois builds podem
   compartilhar o número, e nem por isso são o mesmo código. */
t('a comparação não olha o número, olha o commit',
  versaoNova({ commit:'aaa1111', versao:'0.1.1' }, { commit:'bbb2222', versao:'0.1.1' })
  && !versaoNova({ commit:'aaa1111', versao:'0.1.1' }, { commit:'aaa1111', versao:'9.9.9' }));
/* Com os dois iguais, um aparelho em dia não vê aviso nenhum. */
t('código em dia com o servidor não acusa versão nova',
  !versaoNova({ commit:COMMIT }, servido));

console.log('\n=== A lista de arquivos do app ===');
const naDisco = readdirSync(new URL('../assets/js/', import.meta.url))
  .filter(f => f.endsWith('.js') || f.endsWith('.mjs'))
  .map(f => 'assets/js/' + f).sort();
const naLista = ARQUIVOS_DO_APP.filter(a => a.startsWith('assets/js/')).sort();
const faltando = naDisco.filter(a => !naLista.includes(a));
const sobrando = naLista.filter(a => !naDisco.includes(a));
t('todo módulo de assets/js está na lista', !faltando.length,
  'fora da lista: ' + faltando.join(', '));
t('e a lista não cita módulo que não existe', !sobrando.length,
  'não existem: ' + sobrando.join(', '));
const semPasta = ARQUIVOS_DO_APP.filter(a => !a.startsWith('assets/js/'));
t('os arquivos fora de assets/js também existem',
  semPasta.every(a => existsSync(new URL('../' + a, import.meta.url))),
  semPasta.filter(a => !existsSync(new URL('../' + a, import.meta.url))).join(', '));
t('index.html e o css estão na lista',
  ARQUIVOS_DO_APP.includes('index.html') && ARQUIVOS_DO_APP.includes('assets/css/app.css'));

console.log(falhas
  ? `\n=== ${falhas} de ${total} FALHARAM ===`
  : `\n=== ${total} TESTES DE ATUALIZAÇÃO PASSARAM ===`);
process.exit(falhas ? 1 : 0);
