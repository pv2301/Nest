/* Entrada, login, criação de conta, configuração inicial e biometria.
   Os formulários NÃO re-renderizam a cada tecla: só o trecho que muda é atualizado,
   para o foco e a posição do cursor não se perderem enquanto a pessoa digita. */

import { S, app, registrarTela, ir, voltar, toast, render, autenticar, rodape } from './core.js';
import { Store } from './store.js';
import {
  esc, RINGBG, SEAL, ocupado, ICON, svgIc,
  validaLogin, validaSenha, requisitosSenha, normalizaLogin, sugereLogin, senhaTemporaria,
  criptoDisponivel, soData, iniciais
} from './util.js';
import { tituloNome } from './nomes.mjs';
import { RETENCAO_FOTO_DIAS } from './regras.mjs';
import { PAPEIS_CONTA, FUNCOES } from './vocabulario.js';
import { escolha } from './escolha.js';
import * as Bio from './biometria.js';
import { CONFIG } from '../../config.js';

const val = id => (document.getElementById(id) || {}).value || '';

/* A versão, como número e não como data.

   "Publicada em 26/11 às 15:45" obrigava a comparar duas datas de cabeça para saber se
   o aparelho estava atrasado. Um número se diz por telefone e se compara de relance —
   e é o que se pede a quem relata um problema.

   Fica abaixo da linha de confidencialidade, no pé da tela: é o último dado da página,
   e é onde se procura um número de versão. Na ajuda vai com a data ao lado, porque ali
   há espaço para a pergunta seguinte — "de quando é esta?".

   `comData` existe para a ajuda; na entrada o número sozinho basta. */
const versaoTexto = (comData = false) => {
  if(!S.versao || !S.versao.versao) return '';
  const n = 'v' + S.versao.versao;
  return comData && S.versao.publicado ? `${n} · ${soData(S.versao.publicado)}` : n;
};
const linhaVersao = (comData = false) => versaoTexto(comData)
  ? `<p class="fs11 muted center" style="margin:6px 0 0">${esc(versaoTexto(comData))}</p>` : '';
const marca = () => S.escola.logo
  ? `<div class="logoplate"><img src="${esc(S.escola.logo)}" alt="${esc(S.escola.nome || 'Logo')}" width="134"></div>`
  : `<div style="display:grid;place-items:center">${SEAL.replace('class="seal"','class="seal" style="width:92px;height:92px"')}</div>`;

const cabecalhoMarca = () => `
  <div class="stack s8">
    ${marca()}
    <p class="loginsub">${esc(S.escola.subtitulo || 'Registro interno de ocorrência')}</p>
  </div>`;

/* As turmas são criadas pela gestão. Aqui mostramos só as que existem de verdade —
   oferecer turmas inventadas faria a pessoa escolher algo que não existe. A lista vem
   de estado(), que é público, porque o cadastro acontece antes do login. */
const turmasDisponiveis = () => (S.turmas || []).map(t => t.nome);

const erroBloco = () => S.formErro ? `<div class="notice alert"><span class="ic">!</span><div>${esc(S.formErro)}</div></div>` : '';


/* ---------------------------------------------------------------- entrada */
registrarTela('entrada', () => `
  <div class="loginwrap">
    <div class="ringbg">${RINGBG}</div>
    <div class="stack s18" style="position:relative">
      ${cabecalhoMarca()}
      ${erroBloco()}
      <div class="card lift stack s8">
        <!-- Com biometria cadastrada neste aparelho, entrar não pede login nem senha:
             a chave é descobrível, então é o aparelho que diz de quem ela é. É o que
             vale quando os 30 dias do cookie de sessão vencem — antes disso o portão
             da abertura já resolve, e nem se passa por aqui. -->
        ${Store.bioAqui() ? `
        <button class="btn" ${S.ocupado ? 'disabled' : ''} onclick="app.entrarComBio()">
          ${S.ocupado ? ocupado('Esperando o aparelho…')
            : svgIc(ICON.digital).replace('<svg','<svg width="18" height="18" style="vertical-align:-3px;margin-right:6px"')
              + 'Entrar com a biometria'}</button>
        <button class="btn ghost" onclick="app.ir('entrar')">Entrar com senha</button>`
        : `<button class="btn" onclick="app.ir('entrar')">Entrar</button>`}
        <button class="btn ghost" onclick="app.irCriar()">Criar conta</button>
      </div>
      ${rodape()}
      ${linhaVersao()}
    </div>
  </div>`);

/* ---------------------------------------------------------------- entrar */
registrarTela('entrar', () => `
  <div class="loginwrap">
    <div class="stack s18">
      ${cabecalhoMarca()}
      ${erroBloco()}
      <form class="card lift stack" onsubmit="app.submeterEntrar(event)">
        <div class="field">
          <label for="f-login">Login</label>
          <input class="input" id="f-login" autocomplete="username" inputmode="text"
                 placeholder="nome.sobrenome" oninput="app.normaliza('f-login')">
        </div>
        <div class="field">
          <label for="f-senha">Senha</label>
          <input class="input" id="f-senha" type="password" autocomplete="current-password">
        </div>
        <button class="btn" type="submit" ${S.ocupado ? 'disabled' : ''}>${S.ocupado ? ocupado('Entrando…') : 'Entrar'}</button>
        <button class="btn ghost sm" type="button" style="width:100%" onclick="app.voltar()">Voltar</button>
      </form>
      <button class="btn ghost sm" type="button" style="width:100%"
        onclick="app.ir('recuperar')">Esqueceu a senha?</button>
      ${rodape()}
    </div>
  </div>`);

app.normaliza = id => {
  const el = document.getElementById(id);
  if(!el) return;
  const pos = el.selectionStart;
  const antes = el.value;
  el.value = normalizaLogin(antes);
  const delta = el.value.length - antes.length;
  try { el.setSelectionRange(pos + delta, pos + delta); } catch {}
};

app.submeterEntrar = async ev => {
  ev.preventDefault();
  const login = normalizaLogin(val('f-login')), senha = val('f-senha');
  const e = validaLogin(login);
  if(e) return erro(e);
  if(!senha) return erro('Informe a senha.');
  if(!criptoDisponivel()) return erro('Este navegador não oferece as funções de segurança necessárias. Abra o site por https.');
  S.ocupado = true; S.formErro = null; render();
  try {
    const conta = await Store.entrar(login, senha);
    S.ocupado = false;
    /* A oferta aparece uma vez por aparelho. Quem já cadastrou a biometria, ou já
       respondeu que agora não, entra direto. */
    if(!Store.aparelhoLembrado() && !Store.bioAqui()) return pedirBiometria(conta);
    await autenticar(conta);
  } catch(err){
    S.ocupado = false;
    erro(err.message || 'Não consegui entrar.');
  }
};

function erro(msg){ S.formErro = msg; S.ocupado = false; render(); }

/* ---------------------------------------------------------------- criar conta */
app.irCriar = () => { S.novaConta = { papel:'miss', turma:'' }; ir('criar'); };

registrarTela('criar', () => {
  const n = S.novaConta || (S.novaConta = { papel:'miss', turma:'' });
  return `
  <div class="loginwrap">
    <div class="stack s18">
      <div class="stack s8 center">
        ${SEAL.replace('class="seal"','class="seal" style="width:46px;height:46px;margin:0 auto"')}
        <h1 style="font-size:19px">Criar conta</h1>
      </div>
      ${erroBloco()}
      <form class="card lift stack" onsubmit="app.submeterCriar(event)">
        <div class="field">
          <label for="c-nome">Nome completo</label>
          <input class="input" id="c-nome" autocapitalize="words" autocomplete="name" oninput="app.sugerir()">
        </div>
        <div class="field">
          <label for="c-login">Login</label>
          <input class="input" id="c-login" autocomplete="username" placeholder="nome.sobrenome" oninput="app.normaliza('c-login')">
        </div>
        <div class="field">
          <label for="c-senha">Senha</label>
          <input class="input" id="c-senha" type="password" autocomplete="new-password" oninput="app.checarSenha()">
          <div class="reqs" id="c-reqs">${listaReqs('')}</div>
        </div>
        <div class="field">
          <label for="c-senha2">Repetir a senha</label>
          <input class="input" id="c-senha2" type="password" autocomplete="new-password">
        </div>
        ${escolha({ id:'nc-papel', rotulo:'Sua função',
          opcoes:PAPEIS_CONTA.map(p => ({ valor:p.id, nome:p.nome })),
          valor:n.papel, aoEscolher:v => { n.papel = v; } })}
        ${turmasDisponiveis().length
          ? escolha({ id:'nc-turma', rotulo:'Turma', opcoes:turmasDisponiveis(),
              valor:n.turma, placeholder:'Escolher a turma',
              aoEscolher:v => { n.turma = n.turma === v ? '' : v; } })
          : `<p class="sec-label">Turma</p>
             <p class="fs12 muted" style="margin:0">A gestão definirá sua turma.</p>`}
        <button class="btn" type="submit" ${S.ocupado ? 'disabled' : ''}>${S.ocupado ? ocupado('Enviando…') : 'Enviar para aprovação'}</button>
        <button class="btn ghost sm" type="button" style="width:100%" onclick="app.voltar()">Voltar</button>
      </form>
      ${rodape()}
    </div>
  </div>`;
});

function listaReqs(senha){
  return requisitosSenha(senha).map(r =>
    `<div class="req ${r.ok ? 'ok' : ''}"><span class="bx">${r.ok ? '&check;' : ''}</span>${esc(r.texto)}</div>`
  ).join('');
}

app.checarSenha = () => {
  const el = document.getElementById('c-reqs');
  if(el) el.innerHTML = listaReqs(val('c-senha'));
};

app.sugerir = () => {
  const el = document.getElementById('c-login');
  if(el && !el.dataset.tocado){
    const s = sugereLogin(val('c-nome'));
    if(s) el.value = s;
  }
};

/* Marca o login como editado à mão para parar de sobrescrever com a sugestão. */
document.addEventListener('input', ev => {
  if(ev.target && ev.target.id === 'c-login') ev.target.dataset.tocado = '1';
});


app.submeterCriar = async ev => {
  ev.preventDefault();
  const nome = tituloNome(val('c-nome'));
  const login = normalizaLogin(val('c-login'));
  const senha = val('c-senha'), senha2 = val('c-senha2');
  const n = S.novaConta || {};
  if(nome.split(/\s+/).filter(Boolean).length < 2) return erro('Informe o nome completo, com nome e sobrenome.');
  const eL = validaLogin(login); if(eL) return erro(eL);
  const eS = validaSenha(senha); if(eS) return erro(eS);
  if(senha !== senha2) return erro('As duas senhas não são iguais.');
  if(!criptoDisponivel()) return erro('Este navegador não oferece as funções de segurança necessárias. Abra o site por https.');
  S.ocupado = true; S.formErro = null; render();
  try {
    await Store.criarConta({ nome, login, senha, papel: n.papel || 'miss', turma: n.turma || null });
    S.ocupado = false; S.loginCriado = login; S.novaConta = null;
    ir('criado');
  } catch(err){
    erro(err.message || 'Não consegui criar a conta.');
  }
};

registrarTela('criado', () => `
  <div class="loginwrap">
    <div class="stack s18">
      <div class="stack s8 center">
        <div style="width:68px;height:68px;border-radius:50%;background:var(--accent-soft);display:grid;place-items:center;color:var(--accent-text);margin:0 auto">
          ${svgIc(ICON.ciencia).replace('<svg','<svg width="34" height="34"')}
        </div>
        <h1 style="font-size:19px">Conta enviada</h1>
        <p class="fs13 muted" style="margin:0 8px">
          <b>${esc(S.loginCriado || '')}</b> · aguardando aprovação da gestão
        </p>
      </div>
      ${S.modo === 'local' ? `<div class="notice info"><span class="ic">◆</span><div>
        <b>Modo local</b>: a conta existe só neste aparelho.</div></div>` : ''}
      <button class="btn" onclick="app.ir('entrada')">Voltar ao início</button>
      ${rodape()}
    </div>
  </div>`);

/* ---------------------------------------------------------------- desbloqueio rápido
   Oferecido uma vez, depois do primeiro login neste aparelho.

   Duas forças, e quem decide qual é o aparelho, não nós: onde há biometria (ou código
   de desbloqueio), o desbloqueio rápido É a biometria, e o cadastro cria aqui a chave
   do WebAuthn; onde não há — um computador de mesa sem leitor —, resta o toque, que
   não prova quem é mas é o ato deliberado que impede o app de abrir sozinho.

   `S.bioPossivel` é respondido antes de desenhar, em `pedirBiometria`: perguntar ao
   aparelho é assíncrono e a tela não pode ficar esperando no meio do desenho. Não
   confundir com `Store.bioAqui()`, que é outra coisa — este aparelho PODE fazer
   biometria, aquele diz que ele JÁ TEM uma chave cadastrada. */
registrarTela('biometria', () => {
  const comBio = !!S.bioPossivel;
  return `
  <div class="loginwrap">
    <div class="stack s18">
      <div class="stack s8 center">
        <div style="${comBio
          ? 'width:68px;height:68px;border-radius:50%;background:var(--accent-soft);display:grid;place-items:center;color:var(--accent-text);margin:0 auto'
          : 'display:grid;place-items:center'}">
          ${comBio
            ? svgIc(ICON.digital).replace('<svg','<svg width="34" height="34"')
            : SEAL.replace('class="seal"','class="seal" style="width:62px;height:62px"')}
        </div>
        <h1 style="font-size:19px">Desbloqueio rápido</h1>
        <p class="fs12 muted" style="margin:0 10px">${comBio
          ? `Ao abrir o app neste aparelho, entrar com a sua biometria em vez de
             digitar a senha.`
          : `Ao abrir o app neste aparelho, entrar com um toque em vez de digitar a
             senha.`}</p>
      </div>
      ${erroBloco()}
      <div class="card lift stack s8">
        <button class="btn" ${S.ocupado ? 'disabled' : ''} onclick="app.ativarBiometria(true)">
          ${S.ocupado ? ocupado('Cadastrando…')
            : (comBio ? 'Usar a biometria deste aparelho' : 'Ativar neste aparelho')}</button>
        <button class="btn ghost" ${S.ocupado ? 'disabled' : ''}
          onclick="app.ativarBiometria(false)">Agora não</button>
      </div>
      ${comBio ? `<p class="fs11 muted center" style="margin:0 14px">O aparelho pode
        pedir a biometria ou o código de desbloqueio dele — quem escolhe é o sistema, e
        a sua digital não sai daqui. A sua senha continua funcionando.</p>` : ''}
      ${rodape()}
    </div>
  </div>`;
});

/** Mostra a oferta, já sabendo se este aparelho tem biometria para oferecer. */
async function pedirBiometria(conta){
  S.contaPendenteBio = conta;
  S.bioPossivel = false;
  S.bioPreCadastro = null;
  ir('biometria');
  /* Sem travar a tela: ela nasce com o texto do toque e, se houver biometria, se
     redesenha num piscar com o texto certo. */
  try { S.bioPossivel = await Bio.disponivel(); } catch { S.bioPossivel = false; }
  /* E o desafio do cadastro já fica pronto, pelo mesmo motivo do portão: no iPhone a
     chamada ao aparelho não pode ter uma ida à rede na frente. */
  if(S.bioPossivel){
    try { S.bioPreCadastro = await Bio.opcoesCadastro(); } catch { S.bioPreCadastro = null; }
  }
  if(S.tela === 'biometria') render();
}

app.ativarBiometria = async ativar => {
  const conta = S.contaPendenteBio;
  if(!ativar){
    S.contaPendenteBio = null;
    /* Recusar não grava nada, então a oferta reaparece no próximo login — como já
       era antes desta mudança. É um empurrão para configurar, não um defeito; se
       incomodar, é guardar a recusa numa chave própria. Sem a marca de aparelho
       conhecido, o portão passa a pedir a senha, que é o que a recusa significa. */
    return conta ? autenticar(conta) : ir('entrada');
  }
  if(!conta) return ir('entrada');

  if(S.bioPossivel){
    S.ocupado = true; S.formErro = null; render();
    const pre = S.bioPreCadastro;
    S.bioPreCadastro = null;
    try {
      const { id } = pre
        ? await Bio.cadastrarCom(pre, nomeDoAparelho())
        : await Bio.cadastrar(nomeDoAparelho());
      Store.marcarBio(conta.login, id);
      Store.lembrarAparelho(conta.login);
    } catch(e){
      S.ocupado = false;
      /* Cancelar no sistema não é erro: a tela volta como estava, sem recriminação. */
      if(!Bio.desistiu(e)) S.formErro = e.message || 'Não consegui cadastrar a biometria.';
      return render();
    }
    S.ocupado = false;
  } else {
    Store.lembrarAparelho(conta.login);
  }
  S.contaPendenteBio = null;
  await autenticar(conta);
};

/* Um nome para a pessoa reconhecer o aparelho na lista do perfil. Sai do que o
   navegador conta de si, que é pouco e grosso — e é o bastante para distinguir "o
   celular" do "computador da sala". */
function nomeDoAparelho(){
  const ua = navigator.userAgent || '';
  if(/iPhone/i.test(ua)) return 'iPhone';
  if(/iPad/i.test(ua)) return 'iPad';
  if(/Android/i.test(ua)) return 'Android';
  if(/Macintosh/i.test(ua)) return 'Mac';
  if(/Windows/i.test(ua)) return 'Windows';
  return 'Este aparelho';
}

/* ---------------------------------------------------------------- configuração inicial */
registrarTela('configurar', () => `
  <div class="loginwrap">
    <div class="ringbg">${RINGBG}</div>
    <div class="stack s18" style="position:relative">
      ${cabecalhoMarca()}
      <div class="notice calm"><span class="ic">◆</span><div>
        <b>Configuração inicial.</b> Crie a primeira conta de gestão.
      </div></div>
      ${erroBloco()}
      <form class="card lift stack" onsubmit="app.submeterConfig(event)">
        <div class="field">
          <label for="g-nome">Nome completo</label>
          <input class="input" id="g-nome" autocapitalize="words" autocomplete="name" oninput="app.sugerirGestao()">
        </div>
        <div class="field">
          <label for="g-login">Login</label>
          <input class="input" id="g-login" autocomplete="username" placeholder="nome.sobrenome" oninput="app.normaliza('g-login')">
        </div>
        <div class="field">
          <label for="g-senha">Senha</label>
          <input class="input" id="g-senha" type="password" autocomplete="new-password" oninput="app.checarSenhaG()">
          <div class="reqs" id="g-reqs">${listaReqs('')}</div>
        </div>
        <div class="field">
          <label for="g-senha2">Repetir a senha</label>
          <input class="input" id="g-senha2" type="password" autocomplete="new-password">
        </div>
        ${S.modo === 'api' ? `
        <div class="field">
          <label for="g-codigo">Código de configuração</label>
          <input class="input" id="g-codigo" autocomplete="off">
          <p class="hint">Definido no servidor, em CODIGO_CONFIG.</p>
        </div>` : ''}
        <button class="btn" type="submit" ${S.ocupado ? 'disabled' : ''}>${S.ocupado ? ocupado('Criando…') : 'Criar conta de gestão'}</button>
      </form>
      ${rodape()}
    </div>
  </div>`);

app.sugerirGestao = () => {
  const el = document.getElementById('g-login');
  if(el && !el.value) el.value = sugereLogin(val('g-nome'));
};
app.checarSenhaG = () => {
  const el = document.getElementById('g-reqs');
  if(el) el.innerHTML = listaReqs(val('g-senha'));
};

app.submeterConfig = async ev => {
  ev.preventDefault();
  const nome = tituloNome(val('g-nome')), login = normalizaLogin(val('g-login'));
  const senha = val('g-senha'), senha2 = val('g-senha2'), codigo = val('g-codigo');
  if(nome.split(/\s+/).filter(Boolean).length < 2) return erro('Informe o nome completo.');
  const eL = validaLogin(login); if(eL) return erro(eL);
  const eS = validaSenha(senha); if(eS) return erro(eS);
  if(senha !== senha2) return erro('As duas senhas não são iguais.');
  if(S.modo === 'api' && !codigo) return erro('Informe o código de configuração.');
  if(!criptoDisponivel()) return erro('Este navegador não oferece as funções de segurança necessárias. Abra o site por https.');
  S.ocupado = true; S.formErro = null; render();
  try {
    await Store.configurarPrimeiraGestao({ nome, login, senha, codigo });
    S.ocupado = false; S.precisaConfigurar = false;
    const conta = await Store.entrar(login, senha);
    /* Pelo mesmo caminho do login, e não com um `ir` solto: é `pedirBiometria` que
       pergunta ao aparelho se há biometria para oferecer, e sem ele esta tela
       ofereceria sempre o toque, mesmo num celular. */
    await pedirBiometria(conta);
  } catch(err){
    erro(err.message || 'Não consegui criar a conta de gestão.');
  }
};

/* ---------------------------------------------------------------- troca de senha obrigatória */
registrarTela('trocarSenha', () => `
  <div class="loginwrap">
    <div class="stack s18">
      <div class="stack s8 center">
        <h1 style="font-size:19px">Defina uma nova senha</h1>
        <p class="fs12 muted" style="margin:0 10px">Sua senha foi redefinida pela gestão.</p>
      </div>
      ${erroBloco()}
      <form class="card lift stack" onsubmit="app.submeterTroca(event)">
        <div class="field">
          <label for="t-senha">Nova senha</label>
          <input class="input" id="t-senha" type="password" autocomplete="new-password" oninput="app.checarSenhaT()">
          <div class="reqs" id="t-reqs">${listaReqs('')}</div>
        </div>
        <div class="field">
          <label for="t-senha2">Repetir a nova senha</label>
          <input class="input" id="t-senha2" type="password" autocomplete="new-password">
        </div>
        <button class="btn" type="submit">Salvar e continuar</button>
      </form>
    </div>
  </div>`);

app.checarSenhaT = () => {
  const el = document.getElementById('t-reqs');
  if(el) el.innerHTML = listaReqs(val('t-senha'));
};

app.submeterTroca = async ev => {
  ev.preventDefault();
  const senha = val('t-senha'), senha2 = val('t-senha2');
  const eS = validaSenha(senha); if(eS) return erro(eS);
  if(senha !== senha2) return erro('As duas senhas não são iguais.');
  try {
    await Store.trocarSenha(S.conta.login, senha);
    S.conta.trocarSenha = false;
    toast('Senha atualizada.');
    ir('home', { guardar:false });
  } catch(err){ erro(err.message || 'Não consegui trocar a senha.'); }
};

/* ---------------------------------------------------------------- minha conta */
/* A tela do perfil tinha quatro linhas de ficha técnica e quatro botões de mesmo
   peso. Três delas não diziam nada: "Perfil" repetia o rótulo logo abaixo do nome,
   "Aparelho: desbloqueio rápido ativo" repetia o botão que o desliga, e "Modo:
   compartilhado" era jargão sem ação possível — só o modo local é informação séria,
   e aí vira aviso.

   Agora são três grupos: o que é aparência, o que é deste aparelho e o que é da
   conta. Sair fica separado do resto, porque é a única ação sem volta. */
registrarTela('conta', () => {
  const c = S.conta, lembrado = Store.aparelhoLembrado(), tema = Store.tema();
  const bio = Store.bioAqui();
  /* O nome da função, não o seu id: a tela mostrava "painel" onde a Gestão escreve
     "Painel de estatísticas". */
  const funcoes = (c.funcoes || [])
    .map(id => (FUNCOES.find(f => f.id === id) || {}).nome || id);
  return `<div class="stack s18">
    <div class="row">
      <div class="avatar" style="width:46px;height:46px;font-size:15px">${esc(c.ini)}</div>
      <div class="grow"><h1 style="font-size:17px">${esc(c.nome)}</h1>
        <p class="fs12 muted" style="margin:1px 0 0">${esc(c.login)} · ${esc(c.rotulo)}</p></div>
    </div>

    <div class="stack s8">
      <p class="sec-label" style="margin:0">Aparência</p>
      <!-- Segmentado, e não campo com lista como os campos de formulário: aqui as
           três opções têm ícone — sol, lua, sistema — e só o segmentado desenha ícone;
           numa lista a marca competiria com o texto. Além disso isto não é campo de
           registro: é uma preferência que se vira, e ver as três de uma vez é o valor.
           É um juízo meu dentro do "lista para todo campo"; se a escola preferir
           lista aqui também, é tirar esta linha. -->
      ${escolha({ id:'tema', forcar:'segmentado', opcoes:[
          { valor:'claro',   nome:'Claro',   ic:'sol' },
          { valor:'escuro',  nome:'Escuro',  ic:'lua' },
          { valor:'sistema', nome:'Sistema', ic:'sistema' }
        ], valor:tema, aoEscolher:v => app.tema(v) })}
    </div>

    <div class="stack s8">
      <p class="sec-label" style="margin:0">Este aparelho</p>
      <!-- Biometria primeiro, porque é a mais forte das duas: é a única que prova
           algo sobre quem está ali. O interruptor do toque fica abaixo, e cadastrar a
           biometria liga os dois — o toque é o que resta onde a biometria falha. -->
      <button class="switch" aria-pressed="${!!bio}" ${S.ocupado ? 'disabled' : ''}
        onclick="app.${bio ? 'descadastrarBio' : 'cadastrarBioAqui'}()">
        <span class="grow">
          <span style="display:block;font-size:13px;font-weight:600">Biometria deste aparelho</span>
          <span class="fs11 muted">${bio
            ? 'Entrar com o seu rosto, a sua digital ou o código deste aparelho'
            : 'Usar o rosto, a digital ou o código deste aparelho para entrar'}</span>
        </span>
        <span class="track"></span>
      </button>
      ${S.bioErro ? `<div class="notice alert"><span class="ic">!</span><div>${esc(S.bioErro)}</div></div>` : ''}
      <!-- O que a norma não deixa prometer: não se consegue pedir SÓ a biometria na
           web, e num aparelho compartilhado quem passa é quem está cadastrado nele. -->
      <p class="fs11 muted" style="margin:0 2px">O aparelho pode pedir a biometria ou o
        código de desbloqueio dele — quem escolhe é o sistema. Num aparelho usado por
        várias pessoas, vale a biometria de quem estiver cadastrado nele.</p>

      <button class="switch" aria-pressed="${!!lembrado}"
        onclick="app.${lembrado ? 'revogarAparelho' : 'lembrarEste'}()">
        <span class="grow">
          <span style="display:block;font-size:13px;font-weight:600">Desbloqueio rápido</span>
          <span class="fs11 muted">Ao abrir o app neste aparelho, entrar com um toque
            em vez de digitar a senha</span>
        </span>
        <span class="track"></span>
      </button>

      <!-- A lista carrega a pedido: é tela rara, e quem precisa dela sabe por quê —
           perdeu o celular e quer tirá-lo daqui de outro aparelho. -->
      ${S.bioLista ? `<div class="card flat stack s8">
        <p class="sec-label" style="margin:0">Aparelhos com biometria</p>
        ${S.bioLista.length ? S.bioLista.map(a => `<div class="row">
          <div class="grow">
            <p class="fs13" style="margin:0">${esc(a.apelido || 'Aparelho')}
              ${bio && bio.id === a.id ? '<span class="fs11 muted">· este</span>' : ''}</p>
            <p class="fs11 muted" style="margin:1px 0 0">cadastrado em ${esc(soData(a.criadaEm))}${
              a.usadaEm ? ' · usado em ' + esc(soData(a.usadaEm)) : ' · nunca usado'}</p>
          </div>
          <button class="btn ghost sm" onclick="app.descadastrarBio('${esc(a.id)}')">Remover</button>
        </div>`).join('') : '<p class="fs12 muted" style="margin:0">Nenhum aparelho cadastrado.</p>'}
      </div>` : `<button class="btn ghost sm" style="width:100%"
        onclick="app.verAparelhosBio()">Ver aparelhos com biometria</button>`}
      ${S.modo === 'api' ? '' : `<div class="notice info">Sem servidor configurado: os
        registros ficam guardados só neste aparelho e ninguém mais os vê.</div>`}

      ${S.codigoNovo ? `<div class="card lift stack s8" style="border-color:var(--accent-text)">
        <p class="sec-label" style="margin:0">Guarde este código</p>
        <p class="codigo">${esc(S.codigoNovo)}</p>
        <p class="fs12 muted" style="margin:0">É o que permite você mesma trocar a senha
          se esquecê-la. Não será mostrado de novo — anote, fotografe ou guarde no seu
          gerenciador de senhas.</p>
        <div class="row" style="gap:8px">
          <button class="btn soft sm" style="flex:1" onclick="app.copiarCodigo()">Copiar</button>
          <button class="btn ghost sm" style="flex:1" onclick="app.fecharCodigo()">Já guardei</button>
        </div>
      </div>` : `<button class="urow" onclick="app.gerarRecuperacao()">
        <span class="grow">
          <span class="lin-t">Código de recuperação</span>
          <span class="fs11 muted">${c.recuperacaoEm
            ? 'Criado em ' + esc(soData(c.recuperacaoEm)) + ' · gerar outro invalida o anterior'
            : 'Para trocar a senha sozinha, sem a gestão'}</span>
        </span>
        <span class="fs11 muted">${c.recuperacaoEm ? 'trocar' : 'criar'}</span>
      </button>`}
    </div>

    <div class="stack s8">
      <p class="sec-label" style="margin:0">Conta</p>
      ${funcoes.length ? `<p class="fs12 muted" style="margin:-2px 0 2px">
        Funções concedidas: ${esc(funcoes.join(', '))}</p>` : ''}
      <button class="urow" onclick="app.ir('trocarSenha')">
        <span class="grow"><span class="lin-t">Trocar minha senha</span></span>
        <span class="ch" aria-hidden="true">&rsaquo;</span>
      </button>
      <button class="urow" onclick="app.ir('ajuda')">
        <span class="grow"><span class="lin-t">Como funciona</span></span>
        <span class="ch" aria-hidden="true">&rsaquo;</span>
      </button>
    </div>

    <button class="btn danger" onclick="app.sair()">Sair da conta</button>
    ${rodape()}
  </div>`;
});

app.gerarRecuperacao = async () => {
  try {
    S.codigoNovo = await Store.gerarRecuperacao();
    /* A data vem do servidor na próxima sincronização; aqui basta não mentir. */
    S.conta = { ...S.conta, recuperacaoEm: new Date().toISOString() };
    render();
  } catch(e){ toast('Não consegui gerar: ' + e.message); }
};

app.copiarCodigo = async () => {
  try {
    await navigator.clipboard.writeText(S.codigoNovo);
    toast('Código copiado');
  } catch { toast('Copie o código à mão — este navegador não deixa copiar sozinho.'); }
};

app.fecharCodigo = () => { S.codigoNovo = null; render(); };

/* ---------------------------------------------------------------- recuperar senha

   A tela de login dizia "Fale com a gestão", e numa sexta à noite isso trancava a
   pessoa fora. Com o código que ela guardou, ela se vira. */
registrarTela('recuperar', () => `
  <div class="loginwrap">
    <div class="stack s18">
      ${cabecalhoMarca()}
      ${erroBloco()}
      <form class="card lift stack" onsubmit="app.submeterRecuperar(event)">
        <div class="field">
          <label for="r-login">Login</label>
          <input class="input" id="r-login" autocomplete="username" inputmode="text"
                 placeholder="nome.sobrenome" oninput="app.normaliza('r-login')">
        </div>
        <div class="field">
          <label for="r-codigo">Código de recuperação</label>
          <input class="input" id="r-codigo" autocomplete="one-time-code"
                 placeholder="XXXX-XXXX-XXXX-XXXX" spellcheck="false" autocapitalize="characters">
        </div>
        <div class="field">
          <label for="r-senha">Nova senha</label>
          <input class="input" id="r-senha" type="password" autocomplete="new-password"
                 oninput="app.checarSenhaR()">
          <div class="reqs" id="r-reqs">${listaReqs('')}</div>
        </div>
        <div class="field">
          <label for="r-senha2">Repetir a nova senha</label>
          <input class="input" id="r-senha2" type="password" autocomplete="new-password">
        </div>
        <button class="btn" type="submit" ${S.ocupado ? 'disabled' : ''}>${
          S.ocupado ? ocupado('Trocando…') : 'Trocar a senha'}</button>
        <button class="btn ghost sm" type="button" style="width:100%"
          onclick="app.ir('entrar')">Voltar</button>
      </form>
      <p class="fs11 muted center" style="margin:0">Sem o código, a gestão redefine a senha
        pela tela de Usuários.</p>
      ${rodape()}
    </div>
  </div>`);

app.checarSenhaR = () => {
  const el = document.getElementById('r-reqs');
  if(el) el.innerHTML = listaReqs(val('r-senha'));
};

app.submeterRecuperar = async ev => {
  ev.preventDefault();
  const login = normalizaLogin(val('r-login'));
  const codigo = val('r-codigo'), senha = val('r-senha'), senha2 = val('r-senha2');
  const erroSenha = validaSenha(senha);
  if(!login || !codigo) return erro('Informe o login e o código de recuperação.');
  if(erroSenha) return erro(erroSenha);
  if(senha !== senha2) return erro('As senhas não são iguais.');

  S.ocupado = true; S.formErro = ''; render();
  try {
    await Store.recuperarSenha(login, codigo, senha);
    S.ocupado = false;
    /* A mensagem vem depois do ir(), que limpa S.formErro ao trocar de tela — sem
       isto a pessoa trocava a senha e a tela voltava ao login sem dizer nada. */
    ir('entrar', { guardar:false });
    S.formErro = 'Senha trocada. Entre com a senha nova.';
    render();
  } catch(e){
    erro(e.message);
  }
};

/* Guardado no aparelho e aplicado na raiz. O index.html relê a mesma chave antes da
   pintura, para a próxima abertura já nascer no tema certo. */
app.tema = v => {
  Store.guardarTema(v);
  const raiz = document.documentElement;
  if(v === 'sistema') delete raiz.dataset.theme;
  else raiz.dataset.theme = v === 'escuro' ? 'dark' : 'light';
  const m = document.querySelector('meta[name=theme-color]');
  if(m) m.content = raiz.dataset.theme === 'dark' ? '#101713' : '#00C5BB';
  render();
};

/* Os dois avisos dizem o que muda na PRÓXIMA abertura, que é onde a diferença
   aparece. Antes o aviso dizia "desativado" e nada era desativado: o app continuava
   entrando sozinho pelo cookie, com ou sem a marca. */
/* ---------- biometria, no perfil ---------- */
app.cadastrarBioAqui = async () => {
  S.bioErro = null;
  if(!await Bio.disponivel()){
    S.bioErro = 'Este aparelho não oferece biometria nem código de desbloqueio ao navegador.';
    return render();
  }
  S.ocupado = true; render();
  try {
    const { id } = await Bio.cadastrar(nomeDoAparelho());
    Store.marcarBio(S.conta.login, id);
    /* Cadastrar a biometria liga também o toque: é o que resta quando a biometria
       falha na hora, e deixar o interruptor desligado faria o portão pedir a senha
       mesmo com a biometria cadastrada. */
    Store.lembrarAparelho(S.conta.login);
    S.ocupado = false;
    if(S.bioLista) S.bioLista = await Store.api('bioCredenciais');
    toast('Biometria cadastrada neste aparelho.');
  } catch(e){
    S.ocupado = false;
    if(!Bio.desistiu(e)) S.bioErro = e.message || 'Não consegui cadastrar a biometria.';
  }
  render();
};

/* Sem id, descadastra a deste aparelho; com id, a que a lista aponta — é como se tira
   daqui um celular perdido, de outro aparelho. */
app.descadastrarBio = async id => {
  const bio = Store.bioAqui();
  const alvo = id || (bio && bio.id);
  S.bioErro = null;
  if(!alvo){
    /* Pista local sem id: de uma versão anterior, ou de outra conta. Nada a remover
       no servidor, mas a pista tem de sair, senão a tela segue mentindo. */
    Store.esquecerBio();
    return render();
  }
  S.ocupado = true; render();
  try {
    await Store.api('bioRemover', { id: alvo });
    if(bio && bio.id === alvo) Store.esquecerBio();
    if(S.bioLista) S.bioLista = await Store.api('bioCredenciais');
    toast('Biometria descadastrada.');
  } catch(e){
    S.bioErro = e.message || 'Não consegui descadastrar.';
  }
  S.ocupado = false;
  render();
};

app.verAparelhosBio = async () => {
  S.bioErro = null; S.ocupado = true; render();
  try { S.bioLista = await Store.api('bioCredenciais'); }
  catch(e){ S.bioErro = e.message || 'Não consegui ler a lista.'; }
  S.ocupado = false;
  render();
};

app.revogarAparelho = () => {
  Store.esquecerAparelho();
  toast('Desbloqueio rápido desativado. Na próxima abertura o app vai pedir a sua senha.');
  render();
};
app.lembrarEste = () => {
  Store.lembrarAparelho(S.conta.login);
  toast('Desbloqueio rápido ativado. Na próxima abertura, um toque basta.');
  render();
};

/* ---------------------------------------------------------------- preparar o toque

   No Safari do iOS a chamada ao WebAuthn tem de sair de dentro da ativação do toque, e
   buscar o desafio na rede antes a gasta: numa rede lenta o iPhone recusa, com o mesmo
   erro de quando a pessoa cancela — falharia calado, e só no iPhone. Então a tela pede
   o desafio ao aparecer, e o toque já o encontra pronto.

   Chamado no arranque, nas duas telas que oferecem biometria. Falhar aqui não aparece
   em tela nenhuma: sem o desafio pronto, `entrarComBio` busca na hora, que funciona no
   Android e no computador. */
export async function prepararEntradaBio(){
  const bio = Store.bioAqui();
  if(!bio || S.bioPreEntrada || S.modo !== 'api') return;
  try { S.bioPreEntrada = await Bio.opcoesEntrada(bio.id); }
  catch { S.bioPreEntrada = null; }
}

/* ---------------------------------------------------------------- o portão ao abrir
   Esta tela existia e nunca era alcançada: o app entrava sozinho a partir do cookie
   de sessão, e ela ficou escrita sem ninguém navegar para ela. Agora ela é o portão
   de toda abertura em que há sessão de pé.

   Três modos, do mais forte ao mais fraco:

   - biometria cadastrada neste aparelho: o sistema pede o rosto, o dedo ou o código
     de desbloqueio dele. É o único dos três que prova algo sobre QUEM está ali.
   - desbloqueio rápido sem biometria (um computador sem leitor): um toque. Não prova
     quem é — o cookie já provou —, mas é o ato deliberado que impede o app de estar
     aberto sozinho num aparelho na mesa.
   - desbloqueio rápido desligado: pede a senha. É o que a etiqueta do interruptor
     promete, lida ao contrário.

   Em nenhum dos três se volta ao login do zero: a sessão sabe quem é, e repetir o
   login seria pedir duas vezes o que já se sabe. A senha continua à mão em qualquer
   caso — biometria que falha, dedo machucado, aparelho emprestado. */
registrarTela('desbloquear', () => {
  const c = S.contaGuardada || {};
  const comBio = !!Store.bioAqui();
  const rapido = !!Store.aparelhoLembrado();
  return `
  <div class="loginwrap">
    <div class="ringbg">${RINGBG}</div>
    <div class="stack s18" style="position:relative">
      ${cabecalhoMarca()}
      ${erroBloco()}
      <div class="card lift stack s8">
        <div class="row">
          <div class="avatar">${esc(c.ini || iniciais(c.nome || c.login || '?'))}</div>
          <div class="grow">
            <p class="fs13" style="margin:0;font-weight:600">${esc(c.nome || c.login || '')}</p>
            <p class="fs11 muted" style="margin:1px 0 0">${esc(c.login || '')}</p>
          </div>
        </div>
        ${comBio && !S.pedirSenhaNoPortao ? `
        <button class="btn" ${S.ocupado ? 'disabled' : ''} onclick="app.entrarComBio()">
          ${S.ocupado ? ocupado('Esperando o aparelho…')
            : svgIc(ICON.digital).replace('<svg','<svg width="18" height="18" style="vertical-align:-3px;margin-right:6px"')
              + 'Entrar com a biometria'}</button>
        <button class="btn ghost sm" type="button" style="width:100%"
          onclick="app.senhaNoPortao()">Usar a minha senha</button>`
        : rapido && !S.pedirSenhaNoPortao ? `
        <button class="btn" ${S.ocupado ? 'disabled' : ''} onclick="app.desbloquear()">
          ${S.ocupado ? ocupado('Entrando…') : 'Desbloquear'}</button>` : `
        <form class="stack s8" onsubmit="app.desbloquearComSenha(event)">
          <div class="field">
            <label for="d-senha">Senha</label>
            <input class="input" id="d-senha" type="password" autocomplete="current-password">
          </div>
          <button class="btn" type="submit" ${S.ocupado ? 'disabled' : ''}>
            ${S.ocupado ? ocupado('Entrando…') : 'Entrar'}</button>
        </form>`}
        <button class="btn ghost sm" type="button" style="width:100%"
          onclick="app.usarOutra()">Entrar com outra conta</button>
      </div>
      ${rodape()}
      ${linhaVersao()}
    </div>
  </div>`;
});

app.desbloquear = async () => {
  S.ocupado = true; S.formErro = null; render();
  const conta = await Store.retomarSessao();
  S.ocupado = false;
  if(conta) return autenticar(conta);
  /* A sessão caiu entre abrir a tela e tocar no botão: não há o que destrancar. */
  Store.esquecerAparelho();
  S.contaGuardada = null;
  S.formErro = 'A sessão deste aparelho expirou. Entre com a sua senha.';
  ir('entrar');
};

/* Com o desbloqueio rápido desligado, a senha é o que abre o portão. Conferi-la é
   entrar de novo: o servidor devolve a conta e abre sessão nova, e o caminho é o
   mesmo do login — nada aqui decide sozinho se a senha está certa. */
app.desbloquearComSenha = async ev => {
  ev.preventDefault();
  const senha = val('d-senha');
  const login = (S.contaGuardada || {}).login;
  if(!senha) return erro('Informe a senha.');
  if(!login){ S.formErro = null; return ir('entrar'); }
  S.ocupado = true; S.formErro = null; render();
  try {
    const conta = await Store.entrar(login, senha);
    S.ocupado = false;
    await autenticar(conta);
  } catch(err){
    S.ocupado = false;
    erro(err.message || 'Não consegui entrar.');
  }
};

/* A senha, a pedido, em cima de qualquer um dos outros dois modos: é a saída para
   biometria que não funciona na hora — dedo molhado, rosto no escuro, leitor com
   defeito — sem obrigar a desligar nada no perfil. */
app.senhaNoPortao = () => { S.pedirSenhaNoPortao = true; S.formErro = null; render(); };

/* O portão pela biometria. Entrar aqui abre sessão nova, e é por isso que o mesmo
   caminho serve na tela de entrada, quando não há sessão nenhuma. */
app.entrarComBio = async () => {
  S.formErro = null;
  /* O desafio pronto, se houver, é usado AQUI, sem rede pelo meio: é o que mantém a
     ativação do toque viva no iPhone. Por isso nem o `render` do estado ocupado vem
     antes — ele não gasta a ativação, mas a chamada ao aparelho tem de ser a primeira
     coisa que acontece depois do toque. */
  const pre = S.bioPreEntrada;
  S.bioPreEntrada = null;
  /* `render` é síncrono: não há `await` entre o toque e a chamada ao aparelho, então a
     ativação continua de pé. Serve para o indicador de trabalho e, principalmente,
     para desabilitar o botão — um segundo toque abortaria a primeira chamada. */
  S.ocupado = true; render();
  try {
    const conta = pre ? await Bio.entrarCom(pre) : await Bio.entrar();
    S.pedirSenhaNoPortao = false;
    S.ocupado = false;
    return autenticar(conta);
  } catch(e){
    S.ocupado = false;
    if(Bio.desistiu(e)){
      render();
      return prepararEntradaBio();
    }
    /* A chave sumiu do servidor (descadastrada noutro aparelho, conta recriada): a
       pista local não vale mais, e insistir na biometria só repetiria o erro. */
    if(e && (e.codigo === 'bio' || e.codigo === 'inativo')){
      Store.esquecerBio();
      S.pedirSenhaNoPortao = true;
    }
    S.formErro = (e && e.message) || 'Não consegui entrar com a biometria.';
    render();
    /* O desafio foi consumido pela tentativa: repõe, para um segundo toque não
       precisar de rede. */
    return prepararEntradaBio().then(() => { if(S.tela === 'desbloquear' || S.tela === 'entrada') render(); });
  }
};

app.usarOutra = () => {
  Store.esquecerAparelho(); Store.sair();
  S.contaGuardada = null;
  S.pedirSenhaNoPortao = false;
  ir('entrada', { guardar:false });
  /* A entrada também oferece biometria quando há chave aqui. */
  prepararEntradaBio().then(() => { if(S.tela === 'entrada') render(); });
};

export { senhaTemporaria };

/* ---------------------------------------------------------------- como funciona
   O que a interface deixou de explicar em cada botão fica aqui, num lugar só, para
   quem quiser consultar — fora do caminho de quem já sabe.

   Só entra o que o código cumpre. Ficaram de fora duas regras que o app anunciava e
   nunca teve: a trava de edição com adendos (não existe tela de edição nem de adendo)
   e o prazo de ciência que escalaria sozinho para a gestão (o prazo é uma etiqueta
   fixa, nunca recalculada, e não há escalonamento). */
registrarTela('ajuda', () => `
  <div class="stack s18">
    <div class="card flat">
      <dl class="kv">
        <dt>Quem vê</dt><dd>Cada Miss vê os registros que criou e os das crianças da sua turma. A gestão vê todos.</dd>
        <dt>Ciência</dt><dd>O registro segue para a Miss de cada turma envolvida e depois para a gestão.</dd>
        <dt>Rascunho</dt><dd>Salvo sozinho enquanto você preenche.</dd>
        <dt>Fotos</dt><dd>Apagadas em ${RETENCAO_FOTO_DIAS} dias. Visíveis à cadeia de ciência e à gestão; todo acesso fica em log.</dd>
        <dt>Abrir o app</dt><dd>Ao abrir, o app pede um ato seu antes de mostrar
          qualquer registro: a biometria do aparelho, se você a cadastrou no seu perfil;
          um toque, com o desbloqueio rápido ligado; ou a sua senha. Recarregar a página
          no meio do uso não pede de novo.</dd>
        <dt>Biometria</dt><dd>É a do próprio aparelho — o rosto, o dedo ou o código de
          desbloqueio dele. A sua digital não sai do aparelho nem chega ao sistema: fica
          guardada aqui só uma chave que confere a assinatura. O aparelho decide se pede
          o dedo ou o código, e num aparelho usado por várias pessoas vale a biometria de
          quem estiver cadastrado nele. A sua senha nunca deixa de funcionar.</dd>
        <dt>Contas</dt><dd>A gestão aprova cada conta nova e define função e turma.</dd>
        <dt>Relatório</dt><dd>Três versões: sem identificar (padrão), para a família e de uso interno.</dd>
        <dt>Senha</dt><dd>Esqueceu? Use o código de recuperação do seu perfil. Sem ele, a gestão redefine.</dd>
      </dl>
    </div>
    ${rodape()}
    ${linhaVersao(true)}
  </div>`);
