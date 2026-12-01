/* Utilitários: escape, ícones, marca, criptografia e validações.
   As validações são funções puras de propósito — são testadas isoladamente. */

/* O único import deste arquivo: `semAcento` é usado aqui e mora em citacoes.mjs,
   junto do resto do maquinário de nomes que o servidor também precisa rodar. */
import { semAcento } from './citacoes.mjs';

export const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));

/* ---------- ícones ---------- */
export const svgIc = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;

export const ICON = {
  home:'<path d="M3.2 10.6 12 3.4l8.8 7.2"/><path d="M5.6 9.4V20.2h12.8V9.4"/><path d="M10 20.2v-5.1h4v5.1"/>',
  lista:'<path d="M4 6.5h16"/><path d="M4 12h16"/><path d="M4 17.5h10"/>',
  ciencia:'<path d="M20.4 6.2 9.3 17.4l-5.7-5.7"/>',
  painel:'<rect x="3.2" y="3.2" width="7.2" height="8.4" rx="1.6"/><rect x="13.6" y="3.2" width="7.2" height="5.2" rx="1.6"/><rect x="3.2" y="14.4" width="7.2" height="6.4" rx="1.6"/><rect x="13.6" y="10.8" width="7.2" height="10" rx="1.6"/>',
  usuarios:'<circle cx="9" cy="8" r="3.4"/><path d="M3 20c0-3.3 2.7-5.4 6-5.4s6 2.1 6 5.4"/><path d="M16.4 5.2a3.4 3.4 0 0 1 0 6.1"/><path d="M18.4 14.9c1.7.7 2.9 2.2 2.9 4.1"/>',
  horario:'<circle cx="12" cy="12" r="8.6"/><path d="M12 7.2V12l3.2 2"/>',
  alunos:'<circle cx="12" cy="7.4" r="3.4"/><path d="M4.6 20.4c0-3.9 3.3-6.4 7.4-6.4s7.4 2.5 7.4 6.4"/>',
  busca:'<circle cx="10.8" cy="10.8" r="6.4"/><path d="m15.6 15.6 5 5"/>',
  /* Quatro cantos apontando para fora: abrir em tela cheia. Fechar é um ×, que foi o
     pedido — e é o que se procura no canto superior direito de qualquer painel. */
  expandir:'<path d="M9 4H4v5"/><path d="M15 4h5v5"/><path d="M15 20h5v-5"/><path d="M9 20H4v-5"/>',
  fechar:'<path d="M6 6l12 12"/><path d="M18 6 6 18"/>',
  exportar:'<path d="M12 3.6v10.2"/><path d="M8.2 10.2 12 14l3.8-3.8"/><path d="M4.4 15.4v3.4a1.6 1.6 0 0 0 1.6 1.6h12a1.6 1.6 0 0 0 1.6-1.6v-3.4"/>',
  mais:'<path d="M12 5v14"/><path d="M5 12h14"/>',
  relacoes:'<circle cx="6" cy="6.6" r="2.8"/><circle cx="18" cy="6.6" r="2.8"/><circle cx="12" cy="17.6" r="2.8"/><path d="M8.6 7.8 10.6 15"/><path d="M15.4 7.8 13.4 15"/>',
  sol:'<circle cx="12" cy="12" r="4.2"/><path d="M12 2.8v2.4"/><path d="M12 18.8v2.4"/><path d="M4.5 4.5l1.7 1.7"/><path d="M17.8 17.8l1.7 1.7"/><path d="M2.8 12h2.4"/><path d="M18.8 12h2.4"/><path d="M4.5 19.5l1.7-1.7"/><path d="M17.8 6.2l1.7-1.7"/>',
  lua:'<path d="M20.5 14.4A8.6 8.6 0 0 1 9.6 3.5a8.6 8.6 0 1 0 10.9 10.9Z"/>',
  sistema:'<rect x="2.8" y="4.4" width="18.4" height="12.4" rx="2"/><path d="M8.8 20.4h6.4"/><path d="M12 16.8v3.6"/>',
  digital:'<path d="M12 4.3c-3.1 0-5.6 2.5-5.6 5.6v2.4"/><path d="M12 4.3c3.1 0 5.6 2.5 5.6 5.6v4.4"/><path d="M9.2 9.9a2.8 2.8 0 0 1 5.6 0v6.8"/><path d="M12 9.9v7.6"/><path d="M6.4 15.5v1.6"/><path d="M17.3 17.6a12 12 0 0 1-.5 2.1"/><path d="M7.4 19.9c-.6-1-1-1.9-1-1.9"/>'
};

/* Anéis abertos e desencontrados, como os traços à mão da logo.
   Em tamanho pequeno a letra manual vira borrão, por isso o selo é só de anéis. */
const RINGS = [[18,'var(--fg)',2.3,'101 14',-28],[15.2,'var(--coral)',2.6,'84 12',46],[12.4,'var(--gold)',2.4,'68 10',142],[9.8,'var(--teal)',2.6,'54 8',-104]];
/** O selo da escola, parado ou girando.

    Cada anel vive dentro de um `<g>` próprio, e é o `<g>` que gira. Tem de ser assim:
    o anel já carrega um `transform="rotate(...)"` seu, que é o que desencontra as
    aberturas, e animar o transform do próprio círculo apagaria esse ângulo. O `<g>`
    não tem transform nenhum, então gira limpo — e o `scale` que o estado "pronto" do
    puxar põe no `<svg>` também não briga com nada.

    Foi essa exata armadilha que deixou a roda do puxar passar anos sem girar: o quadro
    `gira` define só o `to`, e o `from` implícito vinha do `scale(1.12)` em vigor. O CSS
    dizia "animation: gira" e o que se via era a roda encolhendo. */
export const selo = (extra = '') => `<svg class="seal${extra ? ' ' + extra : ''}" viewBox="0 0 40 40" aria-hidden="true">
  <circle cx="20" cy="20" r="7.6" fill="var(--mint)"/>
  ${RINGS.map(([r,c,w,d,rot], i)=>`<g class="an${i}"><circle cx="20" cy="20" r="${r}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-dasharray="${d}" transform="rotate(${rot} 20 20)"/></g>`).join('')}
</svg>`;

export const SEAL = selo();

export const RINGBG = `<svg viewBox="0 0 200 200" aria-hidden="true">
  ${[[92,'var(--coral)',3.4,'500 70',-24],[78,'var(--gold)',3.2,'420 60',58],[64,'var(--teal)',3.4,'340 48',158],[50,'var(--mint)',3.2,'270 40',-96]]
    .map(([r,c,w,d,rot])=>`<circle cx="100" cy="100" r="${r}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-dasharray="${d}" transform="rotate(${rot} 100 100)"/>`).join('')}
</svg>`;

/** Rodapé de confidencialidade, ecoando o do formulário em papel.
    O nome vem da configuração — nunca escrito no código. */
export const confRodape = nome =>
  `<div class="conf"><i></i>${esc(nome ? nome + ' · ' : '')}registro interno e confidencial<i></i></div>`;

/* ---------- nomes ---------- */
/** Normaliza o que a pessoa digita no campo de login, enquanto digita. */
export function normalizaLogin(s){
  return semAcento(String(s)).toLowerCase()
    .replace(/[\s_]+/g,'.')
    .replace(/[^a-z.]/g,'')
    .replace(/\.{2,}/g,'.');
}

/** "Ana Paula Ribeiro" -> "ana.paula" */
export function sugereLogin(nome){
  const p = semAcento(String(nome)).toLowerCase().split(/\s+/).filter(x=>x.length>1);
  if(p.length < 2) return '';
  return normalizaLogin(p[0] + '.' + p[1]);
}

export function iniciais(nome){
  const p = String(nome||'').trim().split(/\s+/).filter(Boolean);
  if(!p.length) return '??';
  return ((p[0][0]||'') + (p.length>1 ? p[p.length-1][0] : (p[0][1]||''))).toUpperCase();
}

export function primeiroNome(nome){
  const p = String(nome||'').trim().split(/\s+/);
  return p.length > 1 ? p[0] + ' ' + p[1] : (p[0] || '');
}

/* ---------- validações ---------- */

/** Login no formato nome.sobrenome: minúsculas, ao menos dois segmentos de 2+ letras. */
export function validaLogin(login){
  const v = String(login || '');
  if(!v) return 'Informe o login.';
  if(!/^[a-z]{2,}(\.[a-z]{2,})+$/.test(v)) return 'Use o formato nome.sobrenome, só com letras minúsculas. Ex.: ana.paula';
  if(v.length > 40) return 'Login muito longo.';
  return null;
}

/** Requisitos avaliados um a um, para a tela poder marcar cada um ao vivo. */
export function requisitosSenha(senha){
  const v = String(senha || '');
  return [
    { id:'tam',   texto:'Pelo menos 8 caracteres',          ok: v.length >= 8 },
    { id:'maius', texto:'Uma letra maiúscula',              ok: /[A-ZÀ-Þ]/.test(v) },
    { id:'minus', texto:'Uma letra minúscula',              ok: /[a-zà-þ]/.test(v) },
    { id:'numes', texto:'Um número ou caractere especial',  ok: /[0-9]/.test(v) || /[^A-Za-zÀ-þ0-9]/.test(v) }
  ];
}

export function validaSenha(senha){
  const faltam = requisitosSenha(senha).filter(r => !r.ok);
  return faltam.length ? 'A senha ainda não atende: ' + faltam.map(r=>r.texto.toLowerCase()).join(', ') + '.' : null;
}

/* ---------- derivação de senha ----------
   A senha nunca sai do aparelho: o navegador deriva uma chave com PBKDF2 e é ela que
   viaja. O servidor guarda apenas um resumo dessa chave com um segredo próprio, então
   nem o backup da planilha revela a senha. O sal vem do login para não ser preciso
   consultar o servidor antes de entrar — o que também evita descobrir quais logins existem. */

const ITERACOES = 150000;
/* Prefixo fixo do sal. Neutro de propósito: entra no cálculo da senha de todo mundo,
   então mudar isto depois invalida todas as senhas já criadas. */
const SAL = 'reg:v1:';

function hex(buf){ return [...new Uint8Array(buf)].map(b=>b.toString(16).padStart(2,'0')).join(''); }

export function criptoDisponivel(){
  return typeof crypto !== 'undefined' && crypto.subtle && typeof crypto.subtle.deriveBits === 'function';
}

export async function derivarChave(senha, login){
  if(!criptoDisponivel()) throw new Error('cripto_indisponivel');
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(String(senha)), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name:'PBKDF2', salt: enc.encode(SAL + String(login)), iterations: ITERACOES, hash:'SHA-256' },
    key, 256
  );
  return hex(bits);
}

/** Resumo local da chave derivada — usado só no modo por aparelho. */
export async function resumoLocal(chave){
  const bits = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('local|' + chave));
  return hex(bits);
}

export function senhaTemporaria(){
  const maius='ABCDEFGHJKLMNPQRSTUVWXYZ', minus='abcdefghijkmnopqrstuvwxyz', nums='23456789';
  const r = n => crypto.getRandomValues(new Uint32Array(n));
  const v = r(10);
  let s = maius[v[0]%maius.length];
  for(let i=1;i<=6;i++) s += minus[v[i]%minus.length];
  s += nums[v[7]%nums.length];
  s += nums[v[8]%nums.length];
  return s;
}

/* ---------- datas ---------- */
/** Identificador de registro.

    O antigo era `String(Date.now()).slice(-4)`: quatro dígitos, que dão a volta a
    cada dez segundos. Dois registros criados com 10s, 20s ou um minuto de diferença
    recebiam o mesmo número, e para o servidor isso não era um registro novo — era
    uma edição do que já existia. Um sobrescrevia o outro, em silêncio.

    Agora a data abre (serve para ler e ordenar) e seis caracteres aleatórios fecham.
    Seis, e não quatro: com quatro o alfabeto de 34 letras dá 1,3 milhão de combinações,
    e a chance de duas baterem em mil sorteios é de quase um terço — o paradoxo do
    aniversário. Com seis são 1,5 bilhão, e mil sorteios colidem uma vez em três mil.
    Mesmo assim o servidor recusa número ocupado e o cliente sorteia outro: o acaso não
    é garantia.

    O acaso vem do crypto quando existe; Math.random é só a rede de segurança para um
    navegador antigo. */
export function novoId(agora = new Date()){
  return carimboDoDia(agora) + '-' + sufixoAleatorio(6);
}

const LETRAS_ID = '0123456789ABCDEFGHJKLMNPQRSTUVWXYZ';  /* sem I e O, que viram 1 e 0 */

/** `n` caracteres sorteados, do alfabeto de 34 sem I nem O. */
export function sufixoAleatorio(n){
  const c = globalThis.crypto;
  const bytes = c && c.getRandomValues ? c.getRandomValues(new Uint8Array(n)) : null;
  let fora = '';
  for(let i = 0; i < n; i++){
    const b = bytes ? bytes[i] : Math.floor(Math.random() * 256);
    fora += LETRAS_ID[b % LETRAS_ID.length];
  }
  return fora;
}

/** AAMMDD: abre o id para dar para ler e ordenar. */
const carimboDoDia = agora =>
  [agora.getFullYear() % 100, agora.getMonth() + 1, agora.getDate()]
    .map(x => String(x).padStart(2, '0')).join('');

/** Id de aluno.

    Era `'a' + Date.now().toString(36)`: duas crianças cadastradas no mesmo
    milissegundo nasciam com o MESMO id, e o servidor, achando a linha, fazia UPDATE
    — uma criança sobrescrevia a outra em silêncio. Medido: cinquenta cadastros
    seguidos num laço deram um id só. Entre dois aparelhos é raro, mas é cadastro de
    criança, e o estrago é perder o histórico de uma delas.

    Mesmo conserto dos ids de ocorrência: data mais sufixo sorteado, e o servidor
    recusa um id já ocupado em vez de sobrescrever. */
export function novoIdAluno(agora = new Date()){
  return 'a' + carimboDoDia(agora) + sufixoAleatorio(6);
}

/** Código de recuperação de senha.

    Dezesseis caracteres do mesmo alfabeto de 34 de novoId — sem I e O, que à mão
    viram 1 e 0 — em quatro grupos, para dar para copiar num papel sem errar. São
    cerca de 81 bits: não é um número de seis dígitos que se adivinha, é um segredo.

    Quem tem este código troca a senha de quem a esqueceu, sem a gestão no meio. Por
    isso ele é mostrado uma vez só: o servidor guarda apenas o hash, e não tem como
    mostrá-lo de novo nem para quem o gerou. */
export function novoCodigoRecuperacao(){
  const letras = '0123456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  const c = globalThis.crypto;
  const bytes = c && c.getRandomValues ? c.getRandomValues(new Uint8Array(16)) : null;
  let fora = '';
  for(let i = 0; i < 16; i++){
    const n = bytes ? bytes[i] : Math.floor(Math.random() * 256);
    if(i && i % 4 === 0) fora += '-';
    fora += letras[n % letras.length];
  }
  return fora;
}

/** Como a pessoa digita e como o sistema confere são coisas diferentes: espaço a
    mais, minúscula, hífen esquecido. Tudo isso é a mesma chave. */
export const normalizaCodigo = v =>
  String(v || '').toUpperCase().replace(/[^0-9A-HJ-NP-Z]/g, '');

/** Rótulo de um controle em estado ocupado: o selo girando antes do texto.

    Existe porque "Entrando…" num botão desabilitado não mostra nada acontecendo — e
    nas telas de entrada, cadastro e troca de senha não há barra superior nem faixa de
    modo, então era o único retorno que a pessoa tinha enquanto a rede ia e voltava.
    `.btn` já é flex com gap, então o selo se alinha sozinho. */
export const ocupado = texto => `${selo('girando')}${esc(texto)}`;

export const agoraHora = () => new Date().toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'});
export const agoraData = () => new Date().toLocaleDateString('pt-BR',{day:'2-digit',month:'2-digit'});
export const carimbo = () => new Date().toISOString();

export function quandoLegivel(iso){
  if(!iso) return '';
  const d = new Date(iso), hoje = new Date();
  const mesmoDia = d.toDateString() === hoje.toDateString();
  const ontem = new Date(hoje); ontem.setDate(hoje.getDate()-1);
  const hora = d.toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'});
  if(mesmoDia) return 'Hoje, ' + hora;
  if(d.toDateString() === ontem.toDateString()) return 'Ontem, ' + hora;
  return d.toLocaleDateString('pt-BR',{day:'2-digit',month:'2-digit'}) + ', ' + hora;
}

/* Datas para papel. quandoLegivel() devolve "Hoje, 10h20", que serve na tela e não
   serve num documento: quem ler o impresso semanas depois não sabe que dia era
   "hoje". Aqui a data vem sempre inteira. */
export const dataCompleta = iso => {
  if(!iso) return '';
  const d = new Date(iso);
  if(isNaN(d)) return '';
  return d.toLocaleDateString('pt-BR', { day:'2-digit', month:'2-digit', year:'numeric' })
    + ' às ' + d.toLocaleTimeString('pt-BR', { hour:'2-digit', minute:'2-digit' });
};

export const soData = iso => {
  if(!iso) return '';
  const d = new Date(iso);
  return isNaN(d) ? '' : d.toLocaleDateString('pt-BR', { day:'2-digit', month:'2-digit', year:'numeric' });
};

/* ---------- nomes dentro de texto livre ----------

   Mora em citacoes.mjs. Foi para lá porque o servidor precisa da mesma regra para
   não aceitar registro com citação ambígua pendente, e um .js não é importável como
   módulo ES de dentro do CommonJS — mesma razão de regras.mjs e nomes.mjs.

   Reexportado aqui para quem já importava de util.js continuar importando de
   util.js: a mudança é de arquitetura, não de comportamento. */
export { semAcento, padraoDoNome, formasDoNome, posicaoForma, posicaoNome,
         trocarNomes,
         indiceDePessoas, mencoesNoTexto, resolverCitacoes, citacoesPendentes,
         TITULOS } from './citacoes.mjs';

/* A maiúscula de nome mora em nomes.mjs: a API precisa dela também, e um .js não é
   importável como módulo ES de dentro do CommonJS. Mesma razão de regras.mjs. */
