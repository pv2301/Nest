/* Camada de dados. Dois modos, uma única interface:
   - "local": tudo no localStorage deste aparelho. Funciona sem backend, mas o que é
     criado num celular não aparece em outro.
   - "api":   fala com o Apps Script (backend/Codigo.gs), que guarda na planilha. É o
     modo em que criar conta num aparelho e aprovar em outro funciona de verdade.

   O modo é escolhido por CONFIG.API_URL estar preenchido ou não. Nenhuma outra parte
   do app toca em armazenamento — quando o backend mudar, muda só este arquivo. */

import { CONFIG } from '../../config.js';
import { tituloNome } from './nomes.mjs';
import { RETENCAO_FOTO_DIAS, MOTIVO_MIN, comDevolucao } from './regras.mjs';
import { derivarChave, resumoLocal, carimbo, iniciais, primeiroNome,
         novoCodigoRecuperacao, normalizaCodigo } from './util.js';
import { DEMO_CONTAS, DEMO_OCORRENCIAS, SEMENTE_ALUNOS, SEMENTE_TURMAS } from './demonstracao.js';

const K = { contas:'reg.contas', ocs:'reg.ocorrencias', sessao:'reg.sessao',
            aparelho:'reg.aparelho', alunos:'reg.alunos', turmas:'reg.turmas',
            rascunho:'reg.rascunho', tema:'reg.tema', destrancado:'reg.destrancado',
            bio:'reg.bio' };

/* localStorage pode lançar (janela anônima, dados bloqueados): nunca deixar quebrar. */
const memoria = {};
const LS = {
  ler(k, padrao){
    try { const v = localStorage.getItem(k); return v === null ? padrao : JSON.parse(v); }
    catch { return k in memoria ? memoria[k] : padrao; }
  },
  gravar(k, v){
    memoria[k] = v;
    try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; }
  },
  apagar(k){
    delete memoria[k];
    try { localStorage.removeItem(k); } catch {}
  }
};

/* sessionStorage, e nao localStorage, de proposito: a marca vive enquanto esta aba
   viver, e morre quando ela fecha. E o que distingue "a pessoa abriu o app" de "a
   pagina se recarregou", e e por isso que o portao da abertura nao vira estorvo. */
const SS = {
  ler(k){ try { return sessionStorage.getItem(k); } catch { return null; } },
  gravar(k, v){ try { sessionStorage.setItem(k, v); } catch {} },
  apagar(k){ try { sessionStorage.removeItem(k); } catch {} }
};

export class ErroStore extends Error {
  constructor(mensagem, codigo){ super(mensagem); this.codigo = codigo || 'erro'; }
}

const temApi = () => !!(CONFIG.API_URL && CONFIG.API_URL.trim());

/* A sessão vive num cookie httpOnly posto pelo servidor: o JavaScript daqui não o
   alcança, então um XSS não a rouba. Como a API fica no mesmo endereço do site,
   basta mandar as credenciais da própria origem. */
async function api(acao, dados){
  let resposta;
  try {
    resposta = await fetch(CONFIG.API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ acao, dados: dados || {} })
    });
  } catch {
    throw new ErroStore('Não consegui falar com o servidor. Verifique a conexão.', 'rede');
  }
  let json;
  try { json = await resposta.json(); }
  catch { throw new ErroStore('O servidor respondeu em formato inesperado.', 'resposta'); }
  if(!json || json.ok !== true){
    const e = new ErroStore((json && json.erro) || 'Falha no servidor.', (json && json.codigo) || 'erro');
    e.http = resposta.status;
    throw e;
  }
  return json.dados;
}

/* ---------- contas locais ---------- */
const contasLocais = () => LS.ler(K.contas, []);
const gravarContasLocais = cs => LS.gravar(K.contas, cs);

function publica(c){
  if(!c) return null;
  const { resumo, ...resto } = c;
  return resto;
}

export const Store = {
  modo(){ return temApi() ? 'api' : 'local'; },

  /* A biometria conversa com a API em várias idas e voltas (pedir o desafio, mandar a
     resposta) e não tem estado para guardar aqui: em vez de embrulhar cada ação num
     método, ela usa este caminho direto. Só ela — o resto do app passa pelos métodos,
     que é onde moram as decisões sobre o que guardar no aparelho. */
  api(acao, dados){
    if(!temApi()) throw new ErroStore('Esta instalação não tem servidor.', 'sem_api');
    return api(acao, dados);
  },

  /** Chamado ANTES do login. Diz se falta configurar e entrega as turmas, que a
      tela de cadastro precisa para a pessoa escolher a sua. */
  async estado(){
    if(temApi()) return await api('estado');
    return {
      precisaConfigurar: !contasLocais().some(c => c.papel === 'gestao' && c.status === 'ativo'),
      turmas: LS.ler(K.turmas, [])
    };
  },

  /* ---------- sessão neste aparelho ---------- */
  sessao(){ return LS.ler(K.sessao, null); },
  guardarSessao(s){ LS.gravar(K.sessao, s); },
  sair(){
    LS.apagar(K.sessao);
    SS.apagar(K.destrancado);
    if(temApi()) api('sair').catch(() => {});
  },

  aparelhoLembrado(){ return LS.ler(K.aparelho, null); },
  lembrarAparelho(login){ LS.gravar(K.aparelho, { login, desde: carimbo() }); },
  esquecerAparelho(){ LS.apagar(K.aparelho); },

  /* ---------- o portao desta aba ----------
     Sao duas coisas diferentes, e misturar as duas era o buraco: o cookie de sessao
     diz QUEM e a pessoa, e vale 30 dias; esta marca diz que esta aba ja passou pelo
     portao, e morre com a aba. Antes o cookie sozinho abria o app, e bastava alguem
     abrir o site num aparelho deixado na sala para os registros das criancas
     estarem a vista, sem pedir nada. */
  /* Pista local de que ESTE aparelho tem biometria cadastrada, para a tela saber se
     vale oferecer o botão. É só pista: quem decide é o servidor, que guarda a chave
     pública. Apagá-la à mão não descadastra nada — para isso há a tela do perfil. */
  bioAqui(){ return LS.ler(K.bio, null); },
  marcarBio(login, id){ LS.gravar(K.bio, { login, id, desde: carimbo() }); },
  esquecerBio(){ LS.apagar(K.bio); },

  destrancado(){ return SS.ler(K.destrancado) === '1'; },
  destrancar(){ SS.gravar(K.destrancado, '1'); },
  trancar(){ SS.apagar(K.destrancado); },

  /* ---------- autenticação ---------- */

  /** Cria a primeira conta de gestão. No modo api exige o código definido no deploy. */
  async configurarPrimeiraGestao({ nome, login, senha, codigo }){
    const chave = await derivarChave(senha, login);
    if(temApi()){
      const conta = await api('configurar', { nome, login, chave, codigo });
      return conta;
    }
    const cs = contasLocais();
    if(cs.some(c => c.login === login)) throw new ErroStore('Esse login já existe neste aparelho.', 'duplicado');
    const conta = {
      login, nome, papel:'gestao', turma:null,
      /* Só o painel por padrão: horário e relações são concedidos quando as telas
         existirem, para não ocuparem lugar na barra de abas desde já. */
      funcoes:['painel'],
      status:'ativo', resumo: await resumoLocal(chave),
      criadoEm: carimbo(), aprovadoPor:'(configuração inicial)', aprovadoEm: carimbo()
    };
    cs.push(conta); gravarContasLocais(cs);
    return publica(conta);
  },

  async entrar(login, senha){
    const chave = await derivarChave(senha, login);
    if(temApi()){
      const r = await api('entrar', { login, chave });
      /* Marca local só para saber que há sessão; quem autentica é o cookie. */
      LS.gravar(K.sessao, { login: r.conta.login });
      return r.conta;
    }
    const conta = contasLocais().find(c => c.login === login);
    if(!conta) throw new ErroStore('Login ou senha incorretos.', 'credenciais');
    if(conta.resumo !== await resumoLocal(chave)) throw new ErroStore('Login ou senha incorretos.', 'credenciais');
    if(conta.status === 'pendente') throw new ErroStore('Sua conta ainda está aguardando aprovação da gestão.', 'pendente');
    if(conta.status === 'recusado') throw new ErroStore('Este cadastro não foi aprovado. Procure a coordenação.', 'recusado');
    if(conta.status !== 'ativo') throw new ErroStore('Esta conta está desativada. Procure a coordenação.', 'inativo');
    LS.gravar(K.sessao, { token:'local', login });
    return publica(conta);
  },

  /* A normalização acontece aqui, e não só na tela: é a porta por onde passam os
     dois modos, e no modo local não há servidor nenhum para arrumar depois. */
  async criarConta({ nome, login, senha, papel, turma }){
    nome = tituloNome(nome);
    const chave = await derivarChave(senha, login);
    if(temApi()) return await api('criarConta', { nome, login, chave, papel, turma });
    const cs = contasLocais();
    if(cs.some(c => c.login === login)) throw new ErroStore('Esse login já está em uso. Escolha outro.', 'duplicado');
    const conta = {
      login, nome, papel: papel === 'gestao' ? 'gestao' : 'miss', turma: turma || null,
      funcoes: [], status:'pendente', resumo: await resumoLocal(chave), criadoEm: carimbo()
    };
    cs.push(conta); gravarContasLocais(cs);
    return publica(conta);
  },

  /** Confere o token do aparelho e devolve a conta, ou null. */
  async retomarSessao(){
    if(temApi()){
      /* O cookie decide; o registro local pode nem existir, num aparelho novo. */
      try { return await api('eu'); } catch { return null; }
    }
    const s = this.sessao();
    if(!s || !s.login) return null;
    try {
      const c = contasLocais().find(x => x.login === s.login && x.status === 'ativo');
      return c ? publica(c) : null;
    } catch { return null; }
  },

  /* ---------- recuperação de senha ----------
     O código é sorteado aqui, mostrado uma vez à pessoa e mandado ao servidor, que
     guarda só o hash. Depois disto nem este código nem o servidor conseguem
     mostrá-lo de novo — é o que faz dele um segredo e não uma formalidade. */
  async gerarRecuperacao(){
    const codigo = novoCodigoRecuperacao();
    if(temApi()) await api('gerarRecuperacao', { codigo });
    else {
      const cs = contasLocais();
      const sess = LS.ler(K.sessao, null);
      const c = cs.find(x => x.login === (sess && sess.login));
      if(!c) throw new ErroStore('Conta não encontrada.', 'inexistente');
      c.recuperacao = await resumoLocal(normalizaCodigo(codigo));
      c.recuperacaoEm = carimbo();
      gravarContasLocais(cs);
    }
    return codigo;
  },

  async recuperarSenha(login, codigo, senhaNova){
    const chave = await derivarChave(senhaNova, login);
    if(temApi()) return await api('recuperarSenha', { login, codigo, chave });
    const cs = contasLocais();
    const c = cs.find(x => x.login === login);
    const bate = c && c.recuperacao && c.recuperacao === await resumoLocal(normalizaCodigo(codigo));
    /* Mesma recusa dos dois lados, pelo mesmo motivo. */
    if(!bate) throw new ErroStore('Login ou código de recuperação incorretos.', 'credenciais');
    c.resumo = await resumoLocal(chave);
    delete c.recuperacao; delete c.recuperacaoEm; delete c.trocarSenha;
    gravarContasLocais(cs);
    LS.apagar(K.sessao);
    return true;
  },

  async trocarSenha(login, senhaNova){
    const chave = await derivarChave(senhaNova, login);
    if(temApi()) return await api('trocarSenha', { login, chave });
    const cs = contasLocais(); const c = cs.find(x => x.login === login);
    if(!c) throw new ErroStore('Conta não encontrada.', 'inexistente');
    c.resumo = await resumoLocal(chave); delete c.trocarSenha;
    gravarContasLocais(cs);
  },

  /** Tudo numa ida só. Cada chamada custa ~2,5s no Apps Script, então buscar as
      cinco coleções separadamente custava mais de 12 segundos por sincronização. */
  async sincronizar(){
    if(temApi()) return await api('sincronizar');
    const contas = contasLocais();
    const eu = this.sessao();
    const minha = eu ? contas.find(c => c.login === eu.login) : null;
    return {
      conta: publica(minha),
      ocorrencias: LS.ler(K.ocs, []),
      diretorio: contas.filter(c => c.status === 'ativo')
        .map(c => ({ login:c.login, nome:c.nome, papel:c.papel, turma:c.turma, status:c.status })),
      alunos: LS.ler(K.alunos, []),
      turmas: LS.ler(K.turmas, []),
      contas: minha && minha.papel === 'gestao' ? contas.map(publica) : []
    };
  },

  /* ---------- rascunho do formulário ----------
     Fica no aparelho: é trabalho em andamento, não registro. Sem isto, fechar a aba
     no meio do preenchimento perde tudo. */
  /* Tema do aparelho, não da conta: a mesma pessoa pode querer escuro no celular e
     claro no notebook, e o servidor não tem nada a ver com isso. A chave é lida
     também pelo script do index.html, antes de este módulo existir. */
  tema(){ const t = LS.ler(K.tema, null); return t === 'claro' || t === 'escuro' ? t : 'sistema'; },
  guardarTema(v){ v === 'sistema' ? LS.apagar(K.tema) : LS.gravar(K.tema, v); },

  rascunho(){ return LS.ler(K.rascunho, null); },
  guardarRascunho(r){ LS.gravar(K.rascunho, r); },
  descartarRascunho(){ LS.apagar(K.rascunho); },

  /** Lista enxuta do pessoal ativo (nome, papel, turma), para rotear a cadeia de
      ciência. Qualquer pessoa autenticada pode ler: não traz situação nem senha. */
  async diretorio(){
    if(temApi()) return await api('diretorio');
    return contasLocais()
      .filter(c => c.status === 'ativo')
      .map(c => ({ login:c.login, nome:c.nome, papel:c.papel, turma:c.turma, status:c.status }));
  },

  /* ---------- gestão de usuários ---------- */
  async contas(){
    if(temApi()) return await api('contas');
    return contasLocais().map(publica);
  },

  async atualizarConta(login, patch){
    if(temApi()) return await api('atualizarConta', { login, patch });
    const cs = contasLocais(); const c = cs.find(x => x.login === login);
    if(!c) throw new ErroStore('Conta não encontrada.', 'inexistente');
    Object.assign(c, patch); gravarContasLocais(cs);
    return publica(c);
  },

  /** Devolve a senha temporária, mostrada uma única vez. */
  async redefinirSenha(login, senhaTemp){
    const chave = await derivarChave(senhaTemp, login);
    if(temApi()) return await api('redefinirSenha', { login, chave });
    const cs = contasLocais(); const c = cs.find(x => x.login === login);
    if(!c) throw new ErroStore('Conta não encontrada.', 'inexistente');
    c.resumo = await resumoLocal(chave); c.trocarSenha = true;
    gravarContasLocais(cs);
  },

  /* ---------- alunos e turmas ----------
     Antes eram constantes no código. Agora são dados que a gestão mantém: sem isso,
     uma criança nova obriga a mexer no repositório. Qualquer pessoa autenticada LÊ
     (precisa, para registrar); só a gestão escreve — o backend é quem impõe isso. */

  async alunos(){
    if(temApi()) return await api('alunos');
    return LS.ler(K.alunos, []);
  },

  /* `opcoes.novo` diz a intenção: criar ou editar. Antes criar e editar se
     distinguiam só por achar a linha, e com o id de aluno que dava a volta no mesmo
     milissegundo uma criança nova sobrescrevia outra em silêncio. Mesma correção dos
     ids de ocorrência. */
  async salvarAluno(aluno, opcoes){
    if(aluno && aluno.nome) aluno = { ...aluno, nome: tituloNome(aluno.nome) };
    const novo = !!(opcoes && opcoes.novo);
    if(temApi()) return await api('salvarAluno', { aluno, novo });
    const as = LS.ler(K.alunos, []);
    const i = as.findIndex(a => a.id === aluno.id);
    if(i >= 0 && novo){
      const e = new Error('Já existe um aluno com este código. Tente de novo.');
      e.codigo = 'id_ocupado';
      throw e;
    }
    if(i >= 0) as[i] = { ...as[i], ...aluno, demo:false, avulso:false }; else as.push(aluno);
    LS.gravar(K.alunos, as);
    return aluno;
  },

  async arquivarAluno(id, arquivar = true){
    if(temApi()) return await api('salvarAluno', { aluno: { id, ativo: !arquivar } });
    const as = LS.ler(K.alunos, []);
    const a = as.find(x => x.id === id);
    if(a){ a.ativo = !arquivar; LS.gravar(K.alunos, as); }
    return a;
  },

  async turmas(){
    if(temApi()) return await api('turmas');
    return LS.ler(K.turmas, []);
  },

  async salvarTurma(turma){
    if(turma && turma.nome) turma = { ...turma, nome: tituloNome(turma.nome, { romanos:true }) };
    if(temApi()) return await api('salvarTurma', { turma });
    const ts = LS.ler(K.turmas, []);
    const i = ts.findIndex(t => t.id === turma.id);
    if(i >= 0) ts[i] = { ...ts[i], ...turma, demo:false }; else ts.push(turma);
    LS.gravar(K.turmas, ts);
    return turma;
  },

  async removerAluno(id){
    if(temApi()) return await api('removerAluno', { id });
    /* Mesma regra do servidor no modo local: o nome vai para dentro dos registros
       antes de o cadastro sair, senão eles passariam a apontar para ninguém. */
    const a = LS.ler(K.alunos, []).find(x => x.id === id);
    if(a){
      const ocs = LS.ler(K.ocs, []);
      let mudou = false;
      for(const o of ocs)
        for(const e of (o.envolvidos || []))
          if(e.kid === id){ e.nomeArquivado = a.nome; mudou = true; }
      if(mudou) LS.gravar(K.ocs, ocs);
    }
    LS.gravar(K.alunos, LS.ler(K.alunos, []).filter(x => x.id !== id));
  },

  /* ---------- devolução para correção ----------
     Ação própria, e não um salvarOcorrencia disfarçado: o motivo é obrigatório, e
     quem o cobra com API é o servidor — a auditoria também precisa distinguir uma
     devolução de uma edição qualquer. No modo local não há servidor, então a regra
     é cobrada aqui, com o mesmo mínimo e a mesma função de decisão. */
  async devolverOcorrencia(id, motivo, quem){
    if(temApi()) return await api('devolverOcorrencia', { id, motivo });
    if(String(motivo || '').trim().length < MOTIVO_MIN)
      throw new ErroStore('Diga o que precisa ser ajustado.', 'sem_motivo');
    const ocs = LS.ler(K.ocs, []);
    const i = ocs.findIndex(x => x.id === id);
    if(i < 0) throw new ErroStore('Registro não encontrado.', 'inexistente');
    ocs[i] = comDevolucao(ocs[i], { motivo, porLogin:(quem || {}).login || '',
                                    porNome:(quem || {}).nome || '(este aparelho)' });
    LS.gravar(K.ocs, ocs);
    return ocs[i];
  },

  /* ---------- registros removidos ----------
     Removido aqui quer dizer fora de vista, não fora do banco: o motivo, quem e
     quando ficam no próprio registro, e a gestão pode restaurar. */
  async removerOcorrencia(id, motivo){
    if(temApi()) return await api('removerOcorrencia', { id, motivo });
    const ocs = LS.ler(K.ocs, []);
    const o = ocs.find(x => x.id === id);
    if(!o) throw new ErroStore('Registro não encontrado.', 'inexistente');
    o.removido = { motivo, porQuem:'(este aparelho)', quando:new Date().toISOString() };
    LS.gravar(K.ocs, ocs);
    return o;
  },

  async restaurarOcorrencia(id){
    if(temApi()) return await api('restaurarOcorrencia', { id });
    const ocs = LS.ler(K.ocs, []);
    const o = ocs.find(x => x.id === id);
    if(o) delete o.removido;
    LS.gravar(K.ocs, ocs);
    return o;
  },

  async ocorrenciasRemovidas(){
    if(temApi()) return await api('ocorrenciasRemovidas');
    return LS.ler(K.ocs, []).filter(o => o && o.removido);
  },

  /* Só leitura, e só para a gestão. Não existe par de escrita de propósito. */
  async auditoria(filtro){
    if(temApi()) return await api('auditoria', filtro || {});
    return { linhas: [], acoes: [], pessoas: [] };
  },

  async removerTurma(id){
    if(temApi()) return await api('removerTurma', { id });
    LS.gravar(K.turmas, LS.ler(K.turmas, []).filter(t => t.id !== id));
  },

  /* ---------- ocorrências ---------- */
  async ocorrencias(){
    if(temApi()) return await api('ocorrencias');
    return LS.ler(K.ocs, []).filter(o => o && !o.removido);
  },

  /* `novo` diz a intenção: é um registro nascendo, não uma edição. Sem isso os dois
     casos se distinguiam só por achar a linha, e um id repetido virava sobrescrita
     silenciosa de um registro alheio. */
  async salvarOcorrencia(oc, { novo = false } = {}){
    if(temApi()) return await api('salvarOcorrencia', { ocorrencia: oc, novo });
    const os = LS.ler(K.ocs, []);
    const i = os.findIndex(x => x.id === oc.id);
    if(i >= 0 && novo) throw new ErroStore('Já existe um registro com este número.', 'id_ocupado');
    if(i >= 0) os[i] = oc; else os.unshift(oc);
    LS.gravar(K.ocs, os);
    return oc;
  },

  /* ---------- dados de demonstração ---------- */
  async carregarDemo(){
    /* Antes isto só escrevia no log do servidor e nada era semeado: a gestão clicava
       e nada acontecia. Agora manda os dados, que o front já tem em mãos. */
    if(temApi()) return await api('carregarDemo', {
      turmas: SEMENTE_TURMAS, alunos: SEMENTE_ALUNOS,
      ocorrencias: DEMO_OCORRENCIAS, contas: DEMO_CONTAS
    });
    const cs = contasLocais();
    for(const d of DEMO_CONTAS) if(!cs.some(c => c.login === d.login)) cs.push({ ...d, demo:true });
    gravarContasLocais(cs);

    const ts = LS.ler(K.turmas, []);
    for(const t of SEMENTE_TURMAS) if(!ts.some(x => x.nome === t.nome)) ts.push({ ...t, demo:true });
    LS.gravar(K.turmas, ts);

    const as = LS.ler(K.alunos, []);
    for(const a of SEMENTE_ALUNOS) if(!as.some(x => x.id === a.id)) as.push({ ...a, demo:true });
    LS.gravar(K.alunos, as);

    const os = LS.ler(K.ocs, []);
    for(const o of DEMO_OCORRENCIAS) if(!os.some(x => x.id === o.id)) os.push({ ...o, demo:true });
    os.sort((a,b) => String(b.quandoISO || '').localeCompare(String(a.quandoISO || '')));
    LS.gravar(K.ocs, os);
  },

  /** Conta o que está marcado como demonstração, para a tela avisar antes de limpar. */
  async contarDemo(){
    if(temApi()) return await api('contarDemo');
    const marcado = l => l.filter(x => x.demo).length;
    const n = { turmas: marcado(LS.ler(K.turmas, [])), alunos: marcado(LS.ler(K.alunos, [])),
                ocorrencias: marcado(LS.ler(K.ocs, [])), contas: marcado(contasLocais()) };
    return { ...n, total: n.turmas + n.alunos + n.ocorrencias + n.contas };
  },

  async limparDemo(){
    if(temApi()) return await api('limparDemo');
    const antes = await this.contarDemo();
    gravarContasLocais(contasLocais().filter(c => !c.demo));
    LS.gravar(K.ocs, LS.ler(K.ocs, []).filter(o => !o.demo));
    LS.gravar(K.alunos, LS.ler(K.alunos, []).filter(a => !a.demo));
    LS.gravar(K.turmas, LS.ler(K.turmas, []).filter(t => !t.demo));
    return antes;
  },

  /* ---------- foto ----------
     A imagem sobe direto e sai sempre pela API, que confere a sessão e o acesso
     àquele registro. No modo local não há onde guardar: fica só a marca.

     `kid` diz de qual criança é a imagem; vazio é a foto do ocorrido. O servidor
     confere se essa criança está no registro — a marca decide o que o comunicado da
     família esconde, então não pode ser palavra do cliente. */
  async enviarFoto(ocorrenciaId, arquivo, kid = ''){
    if(!temApi()) return { id:'local-' + Math.random().toString(36).slice(2, 8),
                           kid, dias:RETENCAO_FOTO_DIAS, noRegistro:true, noRelatorio:false };
    let r;
    try {
      r = await fetch(`${CONFIG.API_URL}/foto?ocorrencia=${encodeURIComponent(ocorrenciaId)}`
                      + (kid ? `&crianca=${encodeURIComponent(kid)}` : ''), {
        method:'POST',
        headers:{ 'Content-Type': arquivo.type || 'image/jpeg' },
        credentials:'same-origin',
        body: arquivo
      });
    } catch { throw new ErroStore('Não consegui enviar a foto.', 'rede'); }
    const j = await r.json().catch(() => null);
    if(!j || j.ok !== true) throw new ErroStore((j && j.erro) || 'Falha ao enviar a foto.', 'foto');
    return j.dados;
  },

  urlFoto(id){
    if(!temApi() || !id || String(id).startsWith('local')) return null;
    return `${CONFIG.API_URL}/foto?id=${encodeURIComponent(id)}`;
  },

  /** Muda o que acontece com uma imagem: exibição no registro, no relatório, e a
      preservação (só a gestão). Fica guardado na imagem, então vale para quem abrir o
      registro depois.

      No modo local a marca vive dentro do próprio registro, que é onde o modo local
      guarda tudo. */
  async ajustarAnexo(ocorrenciaId, id, patch){
    if(temApi()) return await api('ajustarAnexo', { id, ...patch });
    const os = LS.ler(K.ocs, []);
    const o = os.find(x => x.id === ocorrenciaId);
    if(!o) return [];
    o.fotos = (o.fotos || []).map(f => f.id === id ? { ...f, ...patch } : f);
    LS.gravar(K.ocs, os);
    return o.fotos;
  },

  async removerFoto(id){
    if(!temApi()) return true;
    const r = await fetch(`${CONFIG.API_URL}/foto?id=${encodeURIComponent(id)}`,
      { method:'DELETE', credentials:'same-origin' });
    const j = await r.json().catch(() => null);
    if(!j || j.ok !== true) throw new ErroStore((j && j.erro) || 'Falha ao remover a foto.', 'foto');
    return true;
  },

  /** Apaga tudo deste aparelho. Só no modo local. */
  reiniciarAparelho(){
    Object.values(K).forEach(LS.apagar);
  }
};

/** Enriquece a conta com campos de exibição que o app usa em várias telas. */
export function perfil(conta){
  if(!conta) return null;
  const rotulos = { miss:'Miss', gestao:'Gestão' };
  const base = rotulos[conta.papel] || conta.papel;
  return {
    ...conta,
    curto: primeiroNome(conta.nome),
    ini: iniciais(conta.nome),
    rotulo: base + (conta.turma ? ' · Turma ' + conta.turma : (conta.papel === 'gestao' ? ' · Coordenação' : '')),
    funcoes: conta.funcoes || []
  };
}

/** Uma função está disponível? Gestão tem o painel por padrão. */
export function temFuncao(conta, f){
  if(!conta) return false;
  if(f === 'painel' && conta.papel === 'gestao') return true;
  return (conta.funcoes || []).includes(f);
}
