/* Ponto de entrada. Decide a primeira tela e inicia o app. */

import { S, render, autenticar, aoAutenticar } from './core.js';
import { Store } from './store.js';
import { criptoDisponivel } from './util.js';
import { ligarPuxar } from './puxar.js';
import { decidirAtualizacao, commitDe, SEGUNDOS_AVISO,
         CHAVE_PENDENTE, CHAVE_RECARREGADO, ARQUIVOS_DO_APP } from './atualizacao.mjs';
import { VERSAO, COMMIT, PUBLICADO } from './versao-carimbada.mjs';

/* Os módulos de tela se registram ao serem importados. */
import { prepararEntradaBio } from './telas-auth.js';
import './telas-inicio.js';
import './telas-formulario.js';
import './telas-detalhe.js';
import './telas-auditoria.js';
import './telas-gestao.js';
import './telas-relatorio.js';
import './telas-visao.js';

function aplicarIdentidade(){
  const nome = S.escola.nome;
  document.title = nome ? `Registros ${nome}` : 'Registro de ocorrências';
}

/* Qual versão está rodando neste aparelho — vinda do carimbo que viaja DENTRO do
   código, não de uma ida ao servidor.

   Existe porque "será que é cache?" era adivinhação dos dois lados. Com a data na
   tela, a primeira pergunta diante de um problema deixa de ser essa. E sem rede
   nenhuma: a data mostrada é a do código que está executando, que é exatamente o que
   quem olha quer saber. */
const EM_USO = { versao: VERSAO, commit: COMMIT, publicado: PUBLICADO };

/** O que o servidor serve AGORA. Falhar aqui não pode atrapalhar nada. */
async function buscarVersao(){
  try {
    const r = await fetch('assets/versao.json', { cache:'no-store' });
    return r.ok ? await r.json() : null;
  } catch { return null; }
}

/* ---------------------------------------------------------------- nova versão */

/* O aviso é discreto de propósito: fonte menor que a do corpo, sobre a superfície, sem
   o tom de destaque. Ele informa; não interrompe. A área de toque é de 44px mesmo
   assim — quem quiser atualizar na hora não precisa acertar um alvo pequeno —, e isso
   sai do espaçamento, não do tamanho da letra. */

let saidaDoAviso = null;

const guardar = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
const lido = k => { try { return localStorage.getItem(k) || ''; } catch { return ''; } };
const esquecer = k => { try { localStorage.removeItem(k); } catch {} };

function fecharAviso(){
  clearTimeout(saidaDoAviso);
  saidaDoAviso = null;
  document.querySelectorAll('.aviso-versao').forEach(e => e.remove());
}

/** Aplica a versão: marca o commit e recarrega.

    A marca vai ANTES do recarregamento, de propósito: se o recarregamento não trouxer
    versão nova, é ela que impede a página de recarregar para sempre. */
function aplicarVersao(commit){
  guardar(CHAVE_RECARREGADO, commit);
  esquecer(CHAVE_PENDENTE);
  location.reload();
}

function mostrarAviso(commit){
  fecharAviso();
  /* Logo ABAIXO da barra superior, não por cima dela: no alto e ao centro a faixa
     cobria o nome de quem está logado por trinta segundos, o que parece defeito. A
     altura vem medida da barra, e não de um número escrito aqui, porque ela muda com
     a tela e com a área segura do aparelho; sem barra (antes do login) vale a folga
     do CSS. */
  const barra = document.getElementById('chrome');
  const alto = barra ? Math.round(barra.getBoundingClientRect().height) : 0;
  /* Guardado assim que o aviso aparece, e não quando ele sai: fechar a aba no
     segundo dez não pode fazer o próximo login esquecer que havia versão nova. */
  guardar(CHAVE_PENDENTE, commit);
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'aviso-versao';
  b.setAttribute('aria-live', 'polite');
  b.textContent = 'Nova versão disponível';
  if(alto) b.style.top = `calc(${alto + 8}px + env(safe-area-inset-top,0px))`;
  b.onclick = () => aplicarVersao(commit);
  document.body.appendChild(b);
  saidaDoAviso = setTimeout(fecharAviso, SEGUNDOS_AVISO * 1000);
}

/** Busca de novo tudo o que o app carrega, para o recarregamento já encontrar os
    arquivos revalidados. É o que "atualizar em segundo plano" quer dizer sem service
    worker. Uma falha aqui não impede nada: o recarregamento buscaria de todo jeito. */
const aquecer = () => Promise.all(
  ARQUIVOS_DO_APP.map(a => fetch(a, { cache:'reload' }).catch(() => null)));

/* Recarregar no meio de um formulário perderia a última frase: o rascunho é gravado a
   cada redesenho, e digitar não redesenha.

   Antes do login não há rascunho, mas há o que a pessoa já digitou nos campos de
   entrada, cadastro ou troca de senha — e um recarregamento silencioso apagaria o
   login e a senha a meio caminho. Então "há algo a perder" passa a incluir qualquer
   campo preenchido numa tela de autenticação. */
const SEM_SESSAO = new Set(['entrada','entrar','criar','criado','biometria','configurar',
                            'trocarSenha','desbloquear','recuperar']);

function digitouAlgo(){
  if(!SEM_SESSAO.has(S.tela)) return false;
  const campos = document.querySelectorAll('#view input, #view textarea');
  return [...campos].some(c => c.type !== 'file' && String(c.value || '').trim() !== '');
}

const formularioAberto = () =>
  (!!S.rascunho && (S.tela === 'wizard' || S.tela === 'rapido')) || digitouAlgo();

/* Entrar e voltar para a aba podem acontecer quase juntos, e duas verificações em
   paralelo buscariam o app inteiro duas vezes. */
let verificando = false;

/** Há versão nova publicada? Chamada no login e quando a aba volta à frente. */
async function verificarAtualizacao(opcoes){
  if(verificando) return;
  verificando = true;
  try { await conferir(opcoes || {}); } finally { verificando = false; }
}

async function conferir({ noLogin = false }){
  const servidor = await buscarVersao();
  const decisao = decidirAtualizacao({ carregada: EM_USO, servidor,
    pendente: lido(CHAVE_PENDENTE), jaRecarregado: lido(CHAVE_RECARREGADO),
    formularioAberto: formularioAberto(), noLogin });
  if(decisao === 'nada') return;

  /* Buscar os arquivos antes de recarregar, nos dois casos: com aviso, porque o toque
     vem depois e o recarregamento tem de ser imediato; sem aviso, porque o
     recarregamento é já. */
  await aquecer();

  const commit = commitDe(servidor);
  if(decisao === 'recarregar') return aplicarVersao(commit);
  mostrarAviso(commit);
}

/* Código velho é recarregado na hora e em silêncio em dois momentos, e os dois contam
   como "não há nada a perder":

   - ao ABRIR o app, com a tela de entrada à vista e nada digitado ainda. É o que faz a
     atualização acontecer enquanto a pessoa se loga, em vez de depois;
   - logo DEPOIS do login, que cobre quem já estava digitando quando a verificação
     voltou — aí os arquivos já estão aquecidos e o recarregamento é imediato.

   Com o commit carimbado no código, um aparelho atrasado é detectável mesmo que o
   cache dele tenha servido js de outro dia. */
aoAutenticar.push(() => verificarAtualizacao({ noLogin:true }));

if(typeof document !== 'undefined'){
  document.addEventListener('visibilitychange', () => {
    /* Vale também antes do login. A guarda de sessão que havia aqui dizia que na tela
       de entrada não há "a quem informar nem o que preservar" — e as duas metades
       deixaram de ser verdade: há a pessoa que está digitando a senha, e há o que ela
       já digitou. Quem decide entre recarregar e avisar é `decidirAtualizacao`, que
       sabe o que há em jogo. */
    if(document.visibilityState === 'visible') verificarAtualizacao();
  });
}

async function iniciar(){
  S.modo = Store.modo();
  S.versao = EM_USO;
  /* Sem await: a tela de entrada não espera pela rede. Se houver versão nova e a
     pessoa ainda não tiver digitado nada, ela recarrega sozinha em segundo plano,
     antes de o login começar. */
  verificarAtualizacao({ noLogin:true });
  aplicarIdentidade();
  render();
  ligarPuxar();

  if(!criptoDisponivel()){
    S.formErro = 'Este navegador não oferece as funções de segurança necessárias. Abra o site por https (ou localhost).';
    S.tela = 'entrada';
    return render();
  }

  try {
    const estado = await Store.estado();
    S.precisaConfigurar = !!estado.precisaConfigurar;
    /* O cadastro acontece sem sessão, então as turmas vêm já no estado público. */
    if(Array.isArray(estado.turmas)) S.turmas = estado.turmas;
    /* A API pode mandar a identidade da escola, mantendo-a fora do repositório. */
    if(estado.escola){
      S.escola = { ...S.escola, ...estado.escola };
      aplicarIdentidade();
    }
  } catch(e){
    S.formErro = 'Não consegui falar com o servidor: ' + e.message;
    S.tela = 'entrada';
    return render();
  }

  if(S.precisaConfigurar){ S.tela = 'configurar'; return render(); }

  /* A sessão guardada diz QUEM é, não que já se pode entrar.

     Entrar sozinho era o buraco: bastava abrir o site num aparelho deixado na sala,
     dentro dos 30 dias do cookie, e os registros das crianças estavam à vista sem
     pedir nada — e desligar o "Desbloqueio rápido" no perfil não mudava isso, porque
     os dois ramos deste trecho faziam exatamente a mesma coisa.

     A marca desta aba é o que impede o portão de virar estorvo: dentro da mesma aba
     já se passou por ele, inclusive no recarregamento que aplica uma versão nova, e
     ele não volta a aparecer. Fechar a aba apaga a marca. */
  const conta = await Store.retomarSessao();
  if(conta){
    if(Store.destrancado()) return autenticar(conta);
    S.contaGuardada = conta;
    S.tela = 'desbloquear';
    S.pronto = true;
    render();
    /* O desafio da biometria fica pronto antes de alguém tocar no botão: é o que
       mantém a chamada ao aparelho dentro da ativação do toque, no iPhone. */
    await prepararEntradaBio();
    if(S.tela === 'desbloquear') render();
    return;
  }
  /* Sem sessão de pé, a marca de aparelho conhecido não tem a que se referir. */
  if(Store.aparelhoLembrado()) Store.esquecerAparelho();

  S.tela = 'entrada';
  S.pronto = true;
  render();
  /* Sem sessão, a entrada oferece a biometria se houver chave neste aparelho — é o
     caminho de volta depois de os 30 dias do cookie vencerem. */
  await prepararEntradaBio();
  if(S.tela === 'entrada') render();
}

iniciar();
