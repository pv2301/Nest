/* Testes do anexo: envio, leitura autorizada, recusa sem acesso e expurgo no prazo.
   O Vercel Blob é substituído por um armazenamento de mentira, para o teste rodar
   sem rede e sem token. */

import { newDb } from 'pg-mem';
import { RETENCAO_FOTO_DIAS as DIAS } from '../assets/js/regras.mjs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
process.env.NODE_ENV = 'teste';
process.env.CODIGO_CONFIG = '424242';

let falhas = 0, total = 0;
const t = (nome, cond, extra) => {
  total++;
  if(cond) console.log('  OK ' + nome);
  else { falhas++; console.log('  XX ' + nome + (extra ? '\n       ' + extra : '')); }
};

const db = newDb();
db.public.registerFunction({ name:'now', returns:'timestamptz', implementation: () => new Date() });
const pg = db.adapters.createPg();

const _db = require('../api/_db.js');
_db.usarFabrica(() => new pg.Pool());

const api = require('../api/index.js');
const foto = require('../api/foto.js');

/* ---------- Blob de mentira ---------- */
const arquivos = new Map();
foto.usarBlob({
  async put(caminho, corpo, opcoes){
    const url = 'https://blob.teste/' + caminho + '-' + Math.random().toString(36).slice(2);
    arquivos.set(url, { corpo, tipo: opcoes.contentType });
    return { url, pathname: caminho };
  },
  async del(url){ arquivos.delete(url); }
});

/* fetch de mentira, para a leitura do anexo */
globalThis.fetch = async url => {
  const a = arquivos.get(String(url));
  if(!a) return { ok:false, status:404 };
  return {
    ok:true,
    headers:{ get: k => k === 'content-type' ? a.tipo : null },
    arrayBuffer: async () => a.corpo
  };
};

let cookie = '';
const resposta = resolve => ({
  statusCode:200,
  setHeader(k, v){ if(k === 'Set-Cookie'){ const c = String(v).split(';')[0]; cookie = c.endsWith('=') ? '' : c; } },
  status(c){ this.statusCode = c; return this; },
  end(b){ resolve({ http:this.statusCode, corpo:b }); },
  json(o){ resolve({ http:this.statusCode, ...o }); }
});

const chamarApi = (acao, dados) => new Promise(r =>
  api({ method:'POST', headers: cookie ? { cookie } : {}, body: JSON.stringify({ acao, dados }) },
      { ...resposta(x => r(x.corpo ? { http:x.http, ...JSON.parse(x.corpo) } : x)),
        setHeader(k, v){ if(k === 'Set-Cookie'){ const c = String(v).split(';')[0]; cookie = c.endsWith('=') ? '' : c; } },
        status(c){ this.statusCode = c; return this; },
        end(b){ r({ http:this.statusCode, ...JSON.parse(b) }); },
        json(o){ r({ http:this.statusCode, ...o }); } }));

function chamarFoto(metodo, query, { corpo, tipo, usarCookie = true } = {}){
  return new Promise(resolve => {
    const req = {
      method: metodo,
      query,
      headers: { ...(tipo ? { 'content-type': tipo } : {}), ...(usarCookie && cookie ? { cookie } : {}) },
      async *[Symbol.asyncIterator](){ if(corpo) yield Buffer.from(corpo); }
    };
    const res = {
      statusCode:200, cabecalhos:{},
      setHeader(k, v){ this.cabecalhos[k] = v; },
      status(c){ this.statusCode = c; return this; },
      end(b){ resolve({ http:this.statusCode, binario:b, cabecalhos:this.cabecalhos }); },
      json(o){ resolve({ http:this.statusCode, ...o }); }
    };
    foto(req, res);
  });
}

const CHAVE_G = 'a'.repeat(64), CHAVE_M = 'b'.repeat(64), CHAVE_O = 'd'.repeat(64);
const IMAGEM = Buffer.from([0xFF,0xD8,0xFF,0xE0, ...Array(200).fill(7)]);

console.log('\n=== Preparação ===');
await chamarApi('configurar', { nome:'Tallita Lima', login:'tallita.lima', chave:CHAVE_G, codigo:'424242' });
await chamarApi('entrar', { login:'tallita.lima', chave:CHAVE_G });
await chamarApi('salvarTurma', { turma:{ id:'t1', nome:'Verde' } });
await chamarApi('salvarAluno', { aluno:{ id:'c1', nome:'Helena Souza', turma:'Verde' } });
await chamarApi('salvarAluno', { aluno:{ id:'c2', nome:'Theo Martins', turma:'Verde' } });
await chamarApi('criarConta', { nome:'Carolina Mendes', login:'carolina.mendes', chave:CHAVE_M, papel:'miss', turma:'Verde' });
await chamarApi('atualizarConta', { login:'carolina.mendes', patch:{ status:'ativo' } });
await chamarApi('criarConta', { nome:'Outra Pessoa', login:'outra.pessoa', chave:CHAVE_O, papel:'miss', turma:'Roxa' });
await chamarApi('atualizarConta', { login:'outra.pessoa', patch:{ status:'ativo' } });

const cookieGestao = cookie;
cookie = '';
await chamarApi('entrar', { login:'carolina.mendes', chave:CHAVE_M });
const cookieMiss = cookie;
await chamarApi('salvarOcorrencia', { ocorrencia:{
  id:'7001', categoria:'Incidente', tipo:'Mordida', sev:2,
  local:'Pátio externo', autorLogin:'carolina.mendes', presenciou:true,
  desc:'Mordida no braço durante o brincar livre, sem rompimento da pele.',
  envolvidos:[{ kid:'c1', papel:'Sofreu', turma:'Verde' }],
  chain:[{ nivel:'Carolina Mendes (Turma Verde)', st:'ok' },{ nivel:'Gestão', st:'now' }] } });
t('cenário montado', true);

console.log('\n=== Envio ===');
let r = await chamarFoto('POST', { ocorrencia:'7001' }, { corpo:IMAGEM, tipo:'image/jpeg' });
t('autora envia a foto', r.ok === true && !!r.dados.id, JSON.stringify(r));
/* O prazo não é escrito aqui: vem de config.js, que é o único lugar onde ele
   existe. Assim mudar o prazo não deixa um teste mentindo. */
t('o prazo informado é o da configuração',
  r.dados && r.dados.dias === DIAS, `${r.dados && r.dados.dias} vs ${DIAS}`);
const fotoId = r.dados && r.dados.id;

r = await chamarFoto('POST', { ocorrencia:'7001' }, { corpo:IMAGEM, tipo:'application/pdf' });
t('tipo não-imagem é recusado', !r.ok && r.codigo === 'tipo' && r.http === 415);

r = await chamarFoto('POST', { ocorrencia:'7001' }, { corpo:IMAGEM, tipo:'image/jpeg', usarCookie:false });
t('sem sessão não envia', !r.ok && r.http === 401);

console.log('\n=== Leitura ===');
r = await chamarFoto('GET', { id: fotoId });
t('autora lê a imagem', r.http === 200 && Buffer.isBuffer(r.binario) && r.binario.length === IMAGEM.length);
t('não é cacheada pelo navegador', r.cabecalhos && r.cabecalhos['Cache-Control'] === 'private, no-store');

r = await chamarFoto('GET', { id: fotoId }, { usarCookie:false });
t('sem sessão não lê', !r.ok && r.http === 401);

cookie = '';
await chamarApi('entrar', { login:'outra.pessoa', chave:CHAVE_O });
r = await chamarFoto('GET', { id: fotoId });
t('Miss de outra turma NÃO lê', !r.ok && r.codigo === 'permissao' && r.http === 403, JSON.stringify(r));

cookie = cookieGestao;
r = await chamarFoto('GET', { id: fotoId });
t('gestão lê', r.http === 200 && Buffer.isBuffer(r.binario));

console.log(`\n=== Retenção de ${DIAS} dias ===`);
let n = await foto.expurgar(new Date());
t('nada expira hoje', n === 0);
t('arquivo continua no armazenamento', arquivos.size === 1);

const depoisDoPrazo = new Date(Date.now() + (DIAS + 1) * 864e5);
n = await foto.expurgar(depoisDoPrazo);
t(`expira aos ${DIAS} dias`, n === 1);
t('arquivo foi apagado de verdade', arquivos.size === 0);

r = await chamarFoto('GET', { id: fotoId });
t('leitura depois do expurgo explica o motivo',
  !r.ok && r.http === 404 && /retenção/i.test(r.erro), JSON.stringify(r));

/* O expurgo apagava o arquivo e a linha e deixava o registro afirmando que tinha foto:
   a tela pedia uma imagem que não existia mais e desenhava um quadro quebrado. O campo
   que explicaria era lido em três telas e nunca escrito em nenhuma. */
r = await chamarApi('ocorrencias');
let oc7001 = (r.dados || []).find(o => o.id === '7001') || {};
t('o registro ficou sabendo que a retenção levou a imagem',
  !!oc7001.fotosPurgadas && oc7001.fotosPurgadas.quantas === 1,
  JSON.stringify(oc7001.fotosPurgadas));
t('com a data em ISO, para o aparelho de quem lê formatar no fuso dele',
  !isNaN(new Date((oc7001.fotosPurgadas || {}).em)), (oc7001.fotosPurgadas || {}).em);
t('e a lista de imagens do registro ficou vazia',
  Array.isArray(oc7001.fotos) && oc7001.fotos.length === 0, JSON.stringify(oc7001.fotos));

console.log('\n=== Preservação pela gestão ===');
/* Antes este teste marcava `preservado` por SQL direto, e passava — mas o botão da
   tela gravava a marca no JSON da ocorrência, e o expurgo lê a coluna do anexo. Agora
   o teste usa o mesmo caminho da tela: se ele voltar a divergir, isto reprova. */
r = await chamarFoto('POST', { ocorrencia:'7001' }, { corpo:IMAGEM, tipo:'image/jpeg' });
const id2 = r.dados.id;

cookie = cookieMiss;
r = await chamarApi('ajustarAnexo', { id:id2, preservado:true });
t('Miss NÃO preserva anexo', !r.ok && r.codigo === 'permissao' && r.http === 403,
  JSON.stringify(r));

cookie = cookieGestao;
r = await chamarApi('ajustarAnexo', { id:id2, preservado:true });
t('gestão preserva pelo caminho da tela', r.ok === true, JSON.stringify(r));
n = await foto.expurgar(depoisDoPrazo);
t('anexo preservado sobrevive ao expurgo', n === 0 && arquivos.size === 1);

r = await chamarApi('auditoria', { limite:40 });
t('e a decisão de preservar entra na auditoria',
  ((r.dados || {}).linhas || []).some(l => l.acao === 'preserva_foto'),
  JSON.stringify(((r.dados || {}).linhas || []).slice(0, 4).map(l => l.acao)));

console.log('\n=== Na fila, ainda não: a regra da foto é a do registro ===');
/* Um registro de duas turmas: a segunda entra na cadeia com `st:"wait"`, atrás da
   primeira. Quem vê o REGISTRO (`quemVe`) exige que seja a vez da Miss ou que a turma
   dela já tenha dado ciência; a regra da foto se contentava com a turma aparecer em
   qualquer ponto da cadeia — inclusive na fila. Duas regras para a mesma pergunta, e a
   mais frouxa governando o dado mais sensível.

   Pela interface não dava para chegar lá, porque o id do anexo não chega a quem não vê
   o registro. Mas a porta existia, e este teste é a fechadura. */
cookie = cookieMiss;
await chamarApi('salvarOcorrencia', { novo:true, ocorrencia:{
  id:'7003', categoria:'Incidente', tipo:'Empurrão', sev:2, local:'Corredor',
  presenciou:true,
  desc:'Empurrão na fila do lanche, sem queda e sem marca na pele.',
  envolvidos:[{ kid:'c1', papel:'Sofreu', turma:'Verde' }] } });
/* A cadeia é do servidor; aqui ela é reescrita à mão para pôr a turma Roxa na fila,
   que é o estado que interessa e que o formulário produz quando há duas turmas.

   Reescrevendo o `dados` inteiro, que é como o próprio código grava — `jsonb_set` não
   existe no pg-mem, e depender dele faria o teste exigir um Postgres de verdade. */
const porCadeia = async cadeia => {
  const linha = await _db.uma('SELECT dados FROM ocorrencias WHERE id=$1', ['7003']);
  const oc = { ...(linha.dados || {}), chain: cadeia };
  await _db.consultar('UPDATE ocorrencias SET dados=$1 WHERE id=$2', [oc, '7003']);
};
await porCadeia([
  { nivel:'Carolina Mendes (Turma Verde)', st:'now' },
  { nivel:'Outra Pessoa (Turma Roxa)', st:'wait' },
  { nivel:'Gestão', st:'wait' }]);

r = await chamarFoto('POST', { ocorrencia:'7003' }, { corpo:IMAGEM, tipo:'image/jpeg' });
const naFila = r.dados && r.dados.id;
t('a autora anexa a imagem', r.ok === true && !!naFila, JSON.stringify(r));

cookie = '';
await chamarApi('entrar', { login:'outra.pessoa', chave:CHAVE_O });
r = await chamarApi('ocorrencias');
t('a Miss na fila NÃO vê o registro',
  r.ok && !(r.dados || []).some(o => o.id === '7003'),
  JSON.stringify((r.dados || []).map(o => o.id)));
r = await chamarFoto('GET', { id: naFila });
t('e também NÃO vê a imagem dele',
  !r.ok && r.codigo === 'permissao' && r.http === 403, JSON.stringify(r));

/* Chegando a vez dela, as duas portas abrem juntas. */
await porCadeia([
  { nivel:'Carolina Mendes (Turma Verde)', st:'ok' },
  { nivel:'Outra Pessoa (Turma Roxa)', st:'now' },
  { nivel:'Gestão', st:'wait' }]);
r = await chamarApi('ocorrencias');
t('chegada a vez dela, o registro aparece',
  r.ok && (r.dados || []).some(o => o.id === '7003'),
  JSON.stringify((r.dados || []).map(o => o.id)));
r = await chamarFoto('GET', { id: naFila });
t('e a imagem também', r.http === 200 && Buffer.isBuffer(r.binario), JSON.stringify(r));

console.log('\n=== Uma imagem por criança, mais a do ocorrido ===');
cookie = cookieMiss;
await chamarApi('salvarOcorrencia', { novo:true, ocorrencia:{
  id:'7002', categoria:'Incidente', tipo:'Empurrão', sev:2, local:'Refeitório',
  presenciou:true,
  desc:'Disputa por um brinquedo no fim do lanche, sem queda e sem marca na pele.',
  envolvidos:[{ kid:'c1', papel:'Sofreu', turma:'Verde' },
              { kid:'c2', papel:'Causou', turma:'Verde' }] } });

const env = async crianca => (await chamarFoto('POST',
  crianca === null ? { ocorrencia:'7002' } : { ocorrencia:'7002', crianca },
  { corpo:IMAGEM, tipo:'image/jpeg' }));

r = await env('c1');
const fHelena = r.dados && r.dados.id;
t('imagem presa à primeira criança', r.ok === true && r.dados.kid === 'c1', JSON.stringify(r));
r = await env('c2');
const fTheo = r.dados && r.dados.id;
t('e outra à segunda', r.ok === true && r.dados.kid === 'c2', JSON.stringify(r));
r = await env(null);
const fContexto = r.dados && r.dados.id;
t('e uma do ocorrido, sem criança', r.ok === true && r.dados.kid === '', JSON.stringify(r));

/* A marca decide o que o comunicado da família esconde: uma imagem presa a uma criança
   que o registro não envolve seria uma imagem que a regra não saberia bloquear. Por
   isso quem confere é o servidor, não a tela. */
r = await env('c9');
t('criança fora do registro é recusada',
  !r.ok && r.codigo === 'dados' && r.http === 422, JSON.stringify(r));

r = await chamarApi('ocorrencias');
const oc7002 = () => ((r.dados || []).find(o => o.id === '7002') || {});
t('as três imagens voltam com o registro, com o dono de cada uma',
  oc7002().fotos.length === 3
  && oc7002().fotos.filter(f => f.kid === 'c1').length === 1
  && oc7002().fotos.filter(f => f.kid === 'c2').length === 1
  && oc7002().fotos.filter(f => !f.kid).length === 1,
  JSON.stringify(oc7002().fotos));
t('todas nascem visíveis no registro e fora do relatório',
  oc7002().fotos.every(f => f.noRegistro === true && f.noRelatorio === false),
  JSON.stringify(oc7002().fotos.map(f => [f.noRegistro, f.noRelatorio])));

console.log('\n=== Exibir ou esconder cada imagem ===');
r = await chamarApi('ajustarAnexo', { id:fHelena, noRegistro:false });
t('a Miss esconde uma imagem no registro', r.ok === true, JSON.stringify(r));
r = await chamarApi('ocorrencias');
t('e só aquela ficou escondida',
  oc7002().fotos.find(f => f.id === fHelena).noRegistro === false
  && oc7002().fotos.find(f => f.id === fTheo).noRegistro === true,
  JSON.stringify(oc7002().fotos.map(f => [f.kid, f.noRegistro])));

r = await chamarApi('ajustarAnexo', { id:fContexto, noRelatorio:true });
r = await chamarApi('ocorrencias');
t('ligar no relatório não mexe no registro',
  oc7002().fotos.find(f => f.id === fContexto).noRelatorio === true
  && oc7002().fotos.find(f => f.id === fContexto).noRegistro === true);

/* Esconder não é proteger, e o código não finge que seja: quem pode abrir o registro
   continua podendo ver a imagem. O que muda é o que aparece de entrada. */
r = await chamarFoto('GET', { id: fHelena });
t('escondida, a imagem continua legível por quem pode ver o registro',
  r.http === 200 && Buffer.isBuffer(r.binario));

cookie = '';
await chamarApi('entrar', { login:'outra.pessoa', chave:CHAVE_O });
r = await chamarApi('ajustarAnexo', { id:fTheo, noRegistro:false });
t('Miss de outra turma não mexe na exibição',
  !r.ok && r.codigo === 'permissao' && r.http === 403, JSON.stringify(r));

console.log('\n=== Expurgo de um registro com três imagens ===');
cookie = cookieGestao;
/* Quantos anexos vencem neste momento, contados do banco. Antes isto era o número 3
   escrito à mão, e o cenário novo da fila acrescentou um quarto anexo — o teste
   passou a reprovar por aritmética do próprio teste, não por defeito do expurgo. */
const vencendo = (await _db.todas(
  'SELECT id FROM anexos WHERE preservado = false')).length;
const antesDoExpurgo = arquivos.size;
n = await foto.expurgar(new Date(Date.now() + (DIAS + 2) * 864e5));
t('o expurgo leva todos os vencidos', n === vencendo, `${n} de ${vencendo}`);
t('e os arquivos saíram do armazenamento', arquivos.size === antesDoExpurgo - vencendo,
  `${arquivos.size} vs ${antesDoExpurgo - vencendo}`);
r = await chamarApi('ocorrencias');
t('o registro soma as SUAS três na marca da retenção',
  oc7002().fotosPurgadas && oc7002().fotosPurgadas.quantas === 3,
  JSON.stringify(oc7002().fotosPurgadas));
t('e nenhuma imagem sobrou nele',
  Array.isArray(oc7002().fotos) && oc7002().fotos.length === 0,
  JSON.stringify(oc7002().fotos));
t('a imagem preservada continua lá', arquivos.size === 1, String(arquivos.size));

console.log(falhas
  ? `\n=== ${falhas} de ${total} FALHARAM ===`
  : `\n=== ${total} TESTES DE FOTO PASSARAM ===`);
process.exit(falhas ? 1 : 0);
