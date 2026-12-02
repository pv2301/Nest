/* Biometria do aparelho, por WebAuthn.

   Não existe no navegador uma API de leitor de digital. O que existe é o WebAuthn: a
   página pede, o navegador repassa ao sistema, e o sistema mostra a sua própria tela —
   Face ID, Touch ID, a digital do Android. A digital nunca sai do aparelho e nunca
   chega aqui; o que chega é a assinatura de um par de chaves criado lá, e o que fica
   guardado aqui é só a chave PÚBLICA, que não abre nada por si.

   Duas honestidades que valem estar escritas, porque a interface precisa dizer o
   mesmo:

   1. Não se consegue exigir "só biometria" na web. O que se pede é verificação do
      usuário, e o sistema pode atendê-la com o código de desbloqueio do aparelho. Por
      isso os textos falam de "biometria ou o código do aparelho".
   2. Num aparelho compartilhado, isto identifica o APARELHO, não a pessoa: quem tiver
      o dedo ou o rosto cadastrado nele passa. Serve bem no celular de cada Miss; num
      tablet de uso comum, é o cadastro do aparelho que manda.

   O desafio vive numa linha de `desafios`, e não num cookie, porque cada requisição
   aqui pode cair numa instância diferente. É de uso único: a verificação apaga a linha
   antes de conferir, então repetir a mesma resposta não entra duas vezes. */

const crypto = require('crypto');
const {
  generateRegistrationOptions, verifyRegistrationResponse,
  generateAuthenticationOptions, verifyAuthenticationResponse
} = require('@simplewebauthn/server');

const { uma, todas, consultar, registrar } = require('./_db');
const A = require('./_auth');
const { ErroApi } = A;

const VIDA_DESAFIO_MS = 5 * 60 * 1000;   // cinco minutos para encostar o dedo

/* ---------- de onde o navegador nos vê ----------

   O RP ID é o host, e a chave nasce presa a ele: trocar de domínio obriga todo mundo a
   cadastrar de novo. `vercel.app` está na lista de sufixos públicos, então tem de ser
   o host inteiro — não dá para usar só "vercel.app".

   Sai do cabeçalho da própria requisição para o app funcionar em localhost, em
   pré-visualização e em produção sem três configurações diferentes. WEBAUTHN_RP_ID
   existe para fixá-lo quando a escola tiver domínio próprio atrás de um proxy que
   reescreva o Host. */
function origemDaRequisicao(req){
  const cab = n => String((req.headers && req.headers[n]) || '').split(',')[0].trim();
  const host = cab('x-forwarded-host') || cab('host');
  const nomeHost = host.split(':')[0];
  if(!nomeHost) throw new ErroApi('Não consegui identificar o endereço do site.', 'host', 400);
  const local = nomeHost === 'localhost' || nomeHost === '127.0.0.1';
  const proto = cab('x-forwarded-proto') || (local ? 'http' : 'https');
  return {
    rpID: process.env.WEBAUTHN_RP_ID || nomeHost,
    /* A origem leva a porta; o RP ID, nunca. */
    origem: `${proto}://${host}`
  };
}

const b64url = b => Buffer.from(b).toString('base64url');
const deB64url = s => Buffer.from(String(s), 'base64url');

/* ---------- desafios ---------- */
async function guardarDesafio(desafio, finalidade, login){
  const id = crypto.randomBytes(16).toString('hex');
  /* Varre os vencidos de carona: é barato e evita a tabela crescer sem fim. */
  await consultar('DELETE FROM desafios WHERE expira_em < now()');
  await consultar(
    'INSERT INTO desafios (id, desafio, finalidade, login, expira_em) VALUES ($1,$2,$3,$4,$5)',
    [id, desafio, finalidade, login || null, new Date(Date.now() + VIDA_DESAFIO_MS)]);
  return id;
}

/** Lê e APAGA: de uso único, para a mesma resposta não servir duas vezes. */
async function consumirDesafio(id, finalidade){
  if(!id) throw new ErroApi('Pedido de biometria sem desafio.', 'desafio', 400);
  const linha = await uma('SELECT * FROM desafios WHERE id = $1', [String(id)]);
  await consultar('DELETE FROM desafios WHERE id = $1', [String(id)]);
  if(!linha || linha.finalidade !== finalidade)
    throw new ErroApi('Este pedido de biometria não vale mais. Tente de novo.', 'desafio', 400);
  if(new Date(linha.expira_em).getTime() < Date.now())
    throw new ErroApi('O pedido de biometria expirou. Tente de novo.', 'desafio', 400);
  return linha;
}

/* ---------- credenciais ---------- */
const publica = c => ({
  id: c.id,
  apelido: c.apelido || '',
  criadaEm: c.criada_em,
  usadaEm: c.usada_em
});

async function daConta(login){
  return todas('SELECT * FROM credenciais WHERE login = $1 ORDER BY criada_em', [login]);
}

/** As credenciais desta conta, para a tela do perfil. */
async function listar(eu){
  return (await daConta(eu.login)).map(publica);
}

/** Descadastrar um aparelho. Só as próprias: o login vem da sessão, não do pedido. */
async function remover(eu, d){
  const id = String((d && d.id) || '');
  if(!id) throw new ErroApi('Qual aparelho?', 'id', 400);
  const r = await consultar('DELETE FROM credenciais WHERE id = $1 AND login = $2',
    [id, eu.login]);
  if(!r.rowCount) throw new ErroApi('Esse aparelho não está cadastrado nesta conta.', 'nao_achei', 404);
  await registrar(eu.login, 'bio_removida', id.slice(0, 12) + '…');
  return { removidos: r.rowCount };
}

/* ---------- cadastrar este aparelho ---------- */
/* Exige sessão: cadastrar a biometria é dizer "este aparelho sou eu", e só quem já
   provou quem é pode dizer isso. */
async function opcoesCadastro(eu, req){
  const { rpID } = origemDaRequisicao(req);
  const jaTem = await daConta(eu.login);
  const opcoes = await generateRegistrationOptions({
    rpName: 'The Nest · registro interno',
    rpID,
    userName: eu.login,
    userDisplayName: eu.nome || eu.login,
    userID: new TextEncoder().encode(eu.login),
    attestationType: 'none',
    /* O mesmo aparelho não se cadastra duas vezes: o sistema avisa em vez de criar
       uma segunda chave que faria a lista do perfil mentir. */
    excludeCredentials: jaTem.map(c => ({
      id: c.id,
      transports: c.transportes ? c.transportes.split(',').filter(Boolean) : undefined
    })),
    authenticatorSelection: {
      /* "platform": a biometria DESTE aparelho, não uma chave USB. */
      authenticatorAttachment: 'platform',
      /* Chave descobrível, se o aparelho souber fazer: é o que permite entrar sem
         digitar o login, porque o próprio aparelho conta de quem é a chave.

         "preferred", e não "required", por causa dos aparelhos antigos: iPadOS 15 e
         anteriores não guardam chave descobrível, e com "required" o cadastro era
         recusado de saída — a biometria simplesmente não existiria num iPad da escola
         que não passe do 15. Com "preferred" a chave é criada de todo modo, e quem
         entra por ela usa o id guardado neste aparelho (veja `opcoesEntrada`). Nos
         aparelhos atuais, Android e iPhone, ela sai descobrível como antes. */
      residentKey: 'preferred',
      /* Exige verificação do usuário. Na prática: biometria, ou o código do
         aparelho, porque a web não consegue pedir só a biometria. */
      userVerification: 'required'
    }
  });
  const desafioId = await guardarDesafio(opcoes.challenge, 'cadastro', eu.login);
  return { desafioId, opcoes };
}

async function cadastrar(eu, d, req){
  const { rpID, origem } = origemDaRequisicao(req);
  const desafio = await consumirDesafio(d && d.desafioId, 'cadastro');
  /* O desafio foi emitido para uma conta; a sessão tem de ser a mesma. */
  if(desafio.login !== eu.login)
    throw new ErroApi('Este pedido de biometria é de outra conta.', 'conta', 403);

  let r;
  try {
    r = await verifyRegistrationResponse({
      response: d.resposta,
      expectedChallenge: desafio.desafio,
      expectedOrigin: origem,
      expectedRPID: rpID,
      requireUserVerification: true
    });
  } catch(e){
    throw new ErroApi('Não consegui cadastrar a biometria: ' + e.message, 'bio', 400);
  }
  if(!r.verified || !r.registrationInfo)
    throw new ErroApi('Não consegui cadastrar a biometria neste aparelho.', 'bio', 400);

  const c = r.registrationInfo.credential;
  const transportes = Array.isArray(c.transports) ? c.transports.join(',') : '';
  const apelido = String((d && d.apelido) || '').slice(0, 60);
  await consultar(
    `INSERT INTO credenciais (id, login, chave_publica, contador, transportes, apelido)
     VALUES ($1,$2,$3,$4,$5,$6)
     ON CONFLICT (id) DO UPDATE SET chave_publica = EXCLUDED.chave_publica,
       contador = EXCLUDED.contador, transportes = EXCLUDED.transportes`,
    [c.id, eu.login, b64url(c.publicKey), Number(c.counter) || 0, transportes, apelido]);
  await registrar(eu.login, 'bio_cadastrada', apelido || c.id.slice(0, 12) + '…');
  return { id: c.id };
}

/* ---------- entrar com a biometria ----------
   SEM sessão de propósito, e é o ponto da coisa: serve tanto para o portão da
   abertura, quando a sessão ainda vale, quanto para voltar ao app depois de os 30
   dias do cookie passarem — nos dois casos sem digitar senha. A chave descobrível é
   o que torna isso possível: quem diz de quem é a chave é o aparelho. */
async function opcoesEntrada(d, req){
  const { rpID } = origemDaRequisicao(req);
  /* Sem `id`, nada de allowCredentials: o aparelho oferece as chaves descobríveis que
     tem para este site, e é assim nos aparelhos atuais.

     Com `id`, a chave é apontada pelo nome. É o que salva o aparelho antigo, cuja
     chave não é descobrível: sem este aviso o navegador não acharia nada e a tela
     diria "nenhuma biometria", com a chave ali. O id vem da pista local do próprio
     aparelho e é só um filtro que o navegador aplica — não revela nada nem autoriza
     nada, porque quem entra ainda tem de assinar o desafio. */
  const id = String((d && d.id) || '').slice(0, 512);
  /* O id só entra se a chave existir de verdade aqui. Apontar uma chave que já foi
     descadastrada — de outro aparelho, ou com a conta recriada — faria o navegador não
     achar nada e recusar com NotAllowedError, que é o MESMO erro de quando a pessoa
     cancela: a tela não teria como explicar, e o toque não faria nada. Sem o id, a
     tentativa cai no caminho descobrível, que funciona nos aparelhos atuais, e no
     aparelho antigo resta a senha, que nunca deixa de funcionar. */
  const aponta = /^[A-Za-z0-9_-]+$/.test(id)
    && !!(await uma('SELECT id FROM credenciais WHERE id = $1', [id]));
  const opcoes = await generateAuthenticationOptions({
    rpID,
    userVerification: 'required',
    ...(aponta ? { allowCredentials: [{ id }] } : {})
  });
  const desafioId = await guardarDesafio(opcoes.challenge, 'entrada', null);
  return { desafioId, opcoes };
}

async function entrar(d, req, res){
  const { rpID, origem } = origemDaRequisicao(req);
  const desafio = await consumirDesafio(d && d.desafioId, 'entrada');
  const resposta = (d && d.resposta) || {};
  const id = String(resposta.id || '');
  const cred = id && await uma('SELECT * FROM credenciais WHERE id = $1', [id]);
  if(!cred){
    await registrar(null, 'bio_negada', 'credencial desconhecida');
    throw new ErroApi('Esta biometria não está cadastrada aqui.', 'bio', 401);
  }

  let r;
  try {
    r = await verifyAuthenticationResponse({
      response: resposta,
      expectedChallenge: desafio.desafio,
      expectedOrigin: origem,
      expectedRPID: rpID,
      requireUserVerification: true,
      credential: {
        id: cred.id,
        publicKey: deB64url(cred.chave_publica),
        counter: Number(cred.contador) || 0,
        transports: cred.transportes ? cred.transportes.split(',').filter(Boolean) : undefined
      }
    });
  } catch(e){
    await registrar(cred.login, 'bio_negada', e.message);
    throw new ErroApi('Não consegui conferir a biometria: ' + e.message, 'bio', 401);
  }
  if(!r.verified){
    await registrar(cred.login, 'bio_negada', 'assinatura não confere');
    throw new ErroApi('Biometria não confere.', 'bio', 401);
  }

  const conta = await uma('SELECT * FROM contas WHERE login = $1', [cred.login]);
  /* A conta pode ter sido desativada depois do cadastro da biometria: a chave
     continua válida, a conta não. Quem decide é o estado da conta, como no login. */
  if(!conta || conta.status !== 'ativo'){
    await registrar(cred.login, 'bio_negada', 'conta ' + ((conta && conta.status) || 'inexistente'));
    throw new ErroApi('Esta conta não está ativa. Procure a coordenação.', 'inativo', 403);
  }

  /* O contador sobe a cada uso e serve contra clonagem do autenticador. Muitos
     aparelhos reportam sempre 0, e aí não há o que comparar — a biblioteca já trata
     isso; aqui é só guardar o que ela devolveu. */
  await consultar('UPDATE credenciais SET contador = $1, usada_em = now() WHERE id = $2',
    [Number(r.authenticationInfo.newCounter) || 0, cred.id]);
  await A.abrirSessao(res, conta.login);
  await registrar(conta.login, 'entrada_bio', '');
  return { conta: A.contaPublica(conta) };
}

module.exports = { opcoesCadastro, cadastrar, opcoesEntrada, entrar, listar, remover };
