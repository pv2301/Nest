/* A biometria do aparelho, do lado do navegador.

   Não há API de leitor de digital na web. Há o WebAuthn: pede-se ao navegador, ele
   repassa ao sistema, e o sistema mostra a própria tela — Face ID, Touch ID, a digital
   do Android. O que volta é a assinatura de um par de chaves criado lá; a digital não
   sai do aparelho.

   As conversões são à mão de propósito. O WebAuthn fala em ArrayBuffer e o JSON fala
   em texto, e os métodos novos que fariam isso sozinhos (`parseCreationOptionsFromJSON`
   e `toJSON`) não existem em todo navegador que a escola possa ter. Vinte linhas aqui
   valem mais que uma biblioteca a mais num projeto sem passo de build. */

import { Store } from './store.js';

/* ---------- base64url <-> bytes ---------- */
const paraBytes = txt => {
  const b64 = String(txt).replace(/-/g, '+').replace(/_/g, '/');
  const cru = atob(b64 + '='.repeat((4 - b64.length % 4) % 4));
  const u8 = new Uint8Array(cru.length);
  for(let i = 0; i < cru.length; i++) u8[i] = cru.charCodeAt(i);
  return u8;
};
const paraTexto = buf => {
  const u8 = new Uint8Array(buf);
  let s = '';
  for(let i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

/** Este navegador sabe o que é WebAuthn? */
export const suportada = () => !!(window.PublicKeyCredential && navigator.credentials
  && navigator.credentials.create && navigator.credentials.get);

/** E este APARELHO tem biometria (ou código de desbloqueio) para oferecer?

    É o que distingue um celular de um computador de mesa sem leitor nenhum: no
    segundo, oferecer o cadastro só levaria a um erro. */
export async function disponivel(){
  if(!suportada()) return false;
  try {
    return await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch { return false; }
}

/* ---------- o desafio vem ANTES do toque ----------

   No Safari do iOS a chamada ao WebAuthn tem de acontecer dentro da ativação do toque.
   Buscar o desafio na rede primeiro gasta essa ativação — numa rede lenta de escola o
   iPhone recusa com NotAllowedError, que é o mesmo erro de quando a pessoa cancela, e
   por isso falharia em silêncio. Então a tela pede o desafio ao desenhar, e o toque já
   o encontra pronto.

   As duas funções abaixo são o par: `opcoes*` fala com o servidor, `*Com` fala com o
   aparelho e é a que precisa do toque. */
export const opcoesCadastro = () => Store.api('bioOpcoesCadastro');
export const opcoesEntrada = id => Store.api('bioOpcoesEntrada', id ? { id } : {});

/* ---------- cadastrar este aparelho ---------- */
export async function cadastrarCom(pre, apelido){
  if(!suportada()) throw new Error('Este navegador não trabalha com biometria.');
  const { desafioId, opcoes } = pre;

  const cred = await navigator.credentials.create({ publicKey: {
    ...opcoes,
    challenge: paraBytes(opcoes.challenge),
    user: { ...opcoes.user, id: paraBytes(opcoes.user.id) },
    excludeCredentials: (opcoes.excludeCredentials || [])
      .map(c => ({ ...c, id: paraBytes(c.id) }))
  }});
  if(!cred) throw new Error('O cadastro da biometria foi cancelado.');

  const r = cred.response;
  const resposta = {
    id: cred.id,
    rawId: paraTexto(cred.rawId),
    type: cred.type,
    clientExtensionResults: cred.getClientExtensionResults
      ? cred.getClientExtensionResults() : {},
    response: {
      clientDataJSON: paraTexto(r.clientDataJSON),
      attestationObject: paraTexto(r.attestationObject),
      /* Por onde o aparelho fala. Serve para o sistema oferecer o caminho certo na
         próxima vez; nem todo navegador sabe dizer. */
      transports: r.getTransports ? r.getTransports() : []
    }
  };
  return Store.api('bioCadastrar', { desafioId, resposta, apelido: apelido || '' });
}

/** Quando não houve como preparar antes: busca e age. Vale no Android e no
    computador; no iPhone é o caminho que pode perder o gesto, por isso é o segundo. */
export async function cadastrar(apelido){
  return cadastrarCom(await opcoesCadastro(), apelido);
}

/* ---------- entrar ----------
   Sem login e sem senha: a chave é descobrível, então é o aparelho que diz de quem
   ela é. Serve no portão da abertura e também quando o cookie de sessão já venceu. */
export async function entrarCom(pre){
  if(!suportada()) throw new Error('Este navegador não trabalha com biometria.');
  const { desafioId, opcoes } = pre;

  const cred = await navigator.credentials.get({ publicKey: {
    ...opcoes,
    challenge: paraBytes(opcoes.challenge),
    allowCredentials: (opcoes.allowCredentials || [])
      .map(c => ({ ...c, id: paraBytes(c.id) }))
  }});
  if(!cred) throw new Error('A biometria foi cancelada.');

  const r = cred.response;
  const resposta = {
    id: cred.id,
    rawId: paraTexto(cred.rawId),
    type: cred.type,
    clientExtensionResults: cred.getClientExtensionResults
      ? cred.getClientExtensionResults() : {},
    response: {
      clientDataJSON: paraTexto(r.clientDataJSON),
      authenticatorData: paraTexto(r.authenticatorData),
      signature: paraTexto(r.signature),
      userHandle: r.userHandle ? paraTexto(r.userHandle) : undefined
    }
  };
  const { conta } = await Store.api('bioEntrar', { desafioId, resposta });
  return conta;
}

export async function entrar(){
  const bio = Store.bioAqui();
  return entrarCom(await opcoesEntrada(bio && bio.id));
}

/** O que o cancelamento do sistema devolve, para a tela não chamar de erro o que foi
    uma escolha da pessoa. `NotAllowedError` é o que vem tanto de cancelar quanto de
    o tempo esgotar — a norma não os distingue, de propósito, para não contar a um
    site o que a pessoa fez na tela do sistema. */
export const desistiu = e => !!e && (e.name === 'NotAllowedError' || e.name === 'AbortError');
