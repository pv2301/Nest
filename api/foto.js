/* Foto da lesão: envio, leitura autorizada e remoção.

   Regras que vêm do desenho, não da tecnologia:
   - a imagem nunca é um link direto; sai por aqui, depois de conferir a sessão e se
     a pessoa está na cadeia de ciência daquele registro ou é gestão;
   - toda visualização vai para o log;
   - some sozinha depois do prazo de retenção (config.js), salvo quando a gestão
     marcou preservar.

   Ressalva: no plano atual do Vercel o arquivo tem URL pública, ainda que impossível
   de adivinhar. Servir por aqui impede listagem e acesso sem sessão, mas quem obtiver
   a URL final consegue abrir. Com retenção curta é aceitável; privacidade real exige
   o recurso pago. */

const crypto = require('crypto');
const { uma, consultar, todas, registrar } = require('./_db');
const A = require('./_auth');
const { ErroApi } = A;

/* O prazo vem de regras.mjs, que é o único lugar onde ele existe. Antes havia um
   número aqui e outro em config.js, e os dois podiam divergir sem ninguém notar: a
   tela prometeria um prazo e o servidor cumpriria outro.

   regras.mjs é .mjs justamente para este arquivo, que é CommonJS, conseguir
   carregá-lo por import dinâmico. */
let _regras = null;
const regras = () => (_regras = _regras || import('../assets/js/regras.mjs'));
const diasRetencao = async () => (await regras()).RETENCAO_FOTO_DIAS;
const TAMANHO_MAX = 6 * 1024 * 1024;
const TIPOS = new Set(['image/jpeg', 'image/png', 'image/webp']);

/* O Blob só é carregado quando existe token: nos testes ele é injetado. */
let blob = null;
function usarBlob(b){ blob = b; }
function obterBlob(){
  if(blob) return blob;
  blob = require('@vercel/blob');
  return blob;
}

/** A pessoa pode ver ou mexer no anexo deste registro?

    É a mesma regra que decide quem vê o REGISTRO: `quemVe`, de regras.mjs. Tem de ser
    a mesma, e por um tempo não foi — esta função se contentava com a turma da Miss
    aparecer em qualquer ponto da cadeia, inclusive ainda na fila atrás de outra turma.
    Medido: a Miss da turma em espera não via o registro na listagem e mesmo assim
    recebia a imagem dele, com 200.

    Pela interface não dava para chegar lá, porque o id do anexo não chega a quem não
    vê o registro. Mas a porta existia, e a regra mais frouxa governava o dado mais
    sensível. Este projeto já fechou a mesma porta uma vez, no salvar; esta era a
    última. */
async function podeVer(eu, ocorrenciaId){
  if(eu.papel === 'gestao') return true;
  const linha = await uma('SELECT dados FROM ocorrencias WHERE id=$1', [ocorrenciaId]);
  if(!linha) return false;
  const { quemVe } = await regras();
  return quemVe(eu, linha.dados || {});
}

async function lerBinario(req){
  const pedacos = [];
  let total = 0;
  for await (const p of req){
    total += p.length;
    if(total > TAMANHO_MAX) throw new ErroApi('Imagem acima de 6 MB.', 'tamanho', 413);
    pedacos.push(p);
  }
  return Buffer.concat(pedacos);
}

async function enviar(req, res){
  const eu = await A.exigeSessao(req);
  const ocorrenciaId = String(req.query?.ocorrencia || '');
  if(!ocorrenciaId) throw new ErroApi('Informe a ocorrência.', 'dados');
  if(!await podeVer(eu, ocorrenciaId)) throw new ErroApi('Sem acesso a esta ocorrência.', 'permissao', 403);

  /* De qual criança é esta imagem. Vazio é a foto do ocorrido.

     Conferido aqui, e não só na tela: quem decide o que o relatório esconde é a
     criança a que a imagem está presa, e uma imagem marcada com uma criança que o
     registro não envolve seria uma imagem que a regra do comunicado da família não
     saberia bloquear. Mesmo motivo de a cadeia de ciência ser recalculada no
     servidor — não é o cliente que define o que protege dado de criança. */
  const kid = String(req.query?.crianca || '');
  if(kid){
    const linha = await uma('SELECT dados FROM ocorrencias WHERE id=$1', [ocorrenciaId]);
    const envolvidos = ((linha && linha.dados) || {}).envolvidos || [];
    if(!envolvidos.some(e => e && e.kid === kid))
      throw new ErroApi('Esta criança não está no registro.', 'dados', 422);
  }

  const tipo = String(req.headers['content-type'] || '').split(';')[0].trim();
  if(!TIPOS.has(tipo)) throw new ErroApi('Envie uma imagem JPEG, PNG ou WebP.', 'tipo', 415);

  const corpo = await lerBinario(req);
  if(!corpo.length) throw new ErroApi('Imagem vazia.', 'dados');

  const id = crypto.randomBytes(16).toString('hex');
  const ext = tipo === 'image/png' ? 'png' : tipo === 'image/webp' ? 'webp' : 'jpg';
  const caminho = `anexos/${ocorrenciaId}/${id}.${ext}`;

  const { put } = obterBlob();
  const salvo = await put(caminho, corpo, {
    access: 'public',
    contentType: tipo,
    addRandomSuffix: true,
    token: process.env.BLOB_READ_WRITE_TOKEN
  });

  const dias = await diasRetencao();
  const expira = new Date(Date.now() + dias * 864e5);
  await consultar(
    `INSERT INTO anexos (id, ocorrencia_id, caminho, url, expira_em, kid)
     VALUES ($1,$2,$3,$4,$5,$6)`,
    [id, ocorrenciaId, salvo.pathname || caminho, salvo.url, expira, kid]);

  await registrar(eu.login, 'anexa_foto', ocorrenciaId);
  return { id, kid, expiraEm: expira.toISOString(), dias,
           noRegistro:true, noRelatorio:false };
}

/** Os anexos de cada registro, na forma que as telas usam.

    Sem a URL do blob: a imagem sai sempre por `servir`, que confere a sessão, confere
    o acesso àquele registro e registra a leitura no log. Entregar a URL aqui
    desmontaria as três coisas de uma vez.

    Vem do banco, e não do JSON da ocorrência, porque é o banco que sabe o que ainda
    existe: quando a retenção apaga um anexo, a lista encolhe sozinha. */
async function listarDe(ocorrenciaIds){
  const ids = (ocorrenciaIds || []).filter(Boolean);
  if(!ids.length) return {};
  const linhas = await todas(
    `SELECT id, ocorrencia_id, kid, mostrar_registro, mostrar_relatorio, preservado, expira_em
       FROM anexos WHERE ocorrencia_id = ANY($1) ORDER BY criado_em, id`, [ids]);
  const por = {};
  for(const a of linhas){
    (por[a.ocorrencia_id] = por[a.ocorrencia_id] || []).push({
      id: a.id,
      kid: a.kid || '',
      noRegistro: a.mostrar_registro !== false,
      noRelatorio: a.mostrar_relatorio === true,
      preservado: a.preservado === true,
      expiraEm: a.expira_em ? new Date(a.expira_em).toISOString() : null
    });
  }
  return por;
}

/** Muda o que acontece com uma imagem: se ela aparece no registro, se aparece no
    relatório, e se a gestão a tira da exclusão automática.

    Exibir é de quem pode ver o registro, a mesma régua de quem pode anexar; não é
    controle de acesso, é o que aparece de entrada para quem abrir o registro depois.
    Preservar é só da gestão, porque estende a guarda de uma imagem de criança além do
    prazo que a escola prometeu.

    `preservado` vivia no JSON da ocorrência, e a retenção lê a coluna daqui: o botão
    "Preservar anexo" mudava o texto da tela e a imagem saía na data de sempre. Agora
    escreve onde o expurgo olha. */
async function ajustarAnexo(eu, d){
  const id = String((d && d.id) || '');
  const anexo = await uma('SELECT ocorrencia_id FROM anexos WHERE id=$1', [id]);
  if(!anexo) throw new ErroApi('Anexo não encontrado ou já removido pela retenção.', 'inexistente', 404);
  if(!await podeVer(eu, anexo.ocorrencia_id))
    throw new ErroApi('Sem acesso a este anexo.', 'permissao', 403);

  /* Os nomes de coluna são literais daqui, nunca do pedido: o que vem de fora são só
     os valores, e eles vão por parâmetro. */
  const campos = [], valores = [];
  if(d.noRegistro !== undefined){ campos.push('mostrar_registro'); valores.push(!!d.noRegistro); }
  if(d.noRelatorio !== undefined){ campos.push('mostrar_relatorio'); valores.push(!!d.noRelatorio); }
  if(d.preservado !== undefined){
    if(eu.papel !== 'gestao')
      throw new ErroApi('Só a gestão preserva um anexo.', 'permissao', 403);
    campos.push('preservado'); valores.push(!!d.preservado);
  }
  if(!campos.length) throw new ErroApi('Nada a mudar.', 'dados');

  await consultar(
    `UPDATE anexos SET ${campos.map((c, i) => `${c}=$${i + 1}`).join(', ')}
      WHERE id=$${campos.length + 1}`, [...valores, id]);

  /* Duas linhas de auditoria quando são dois assuntos: esconder uma imagem e mantê-la
     além do prazo são decisões diferentes, e quem lê o log precisa distingui-las. */
  const onde = anexo.ocorrencia_id + ' ' + id;
  const exibicao = campos.filter(c => c !== 'preservado');
  if(exibicao.length)
    await registrar(eu.login, 'visibilidade_foto',
      onde + ' ' + exibicao.map(c => c + '=' + valores[campos.indexOf(c)]).join(' '));
  if(campos.includes('preservado'))
    await registrar(eu.login, 'preserva_foto',
      onde + (valores[campos.indexOf('preservado')] ? ' fora da exclusão automática' : ' volta à retenção'));

  return (await listarDe([anexo.ocorrencia_id]))[anexo.ocorrencia_id] || [];
}

async function servir(req, res){
  const eu = await A.exigeSessao(req);
  const id = String(req.query?.id || '');
  const anexo = await uma('SELECT * FROM anexos WHERE id=$1', [id]);
  if(!anexo) throw new ErroApi('Anexo não encontrado ou já removido pela retenção.', 'inexistente', 404);
  if(!await podeVer(eu, anexo.ocorrencia_id))
    throw new ErroApi('Sem acesso a este anexo.', 'permissao', 403);

  await registrar(eu.login, 've_foto', anexo.ocorrencia_id + ' ' + id);

  const r = await fetch(anexo.url);
  if(!r.ok) throw new ErroApi('Não consegui ler o arquivo.', 'arquivo', 502);
  const buf = Buffer.from(await r.arrayBuffer());
  res.setHeader('Content-Type', r.headers.get('content-type') || 'image/jpeg');
  res.setHeader('Cache-Control', 'private, no-store');
  res.status(200).end(buf);
}

async function remover(req){
  const eu = await A.exigeGestao(req);
  const id = String(req.query?.id || '');
  const anexo = await uma('SELECT * FROM anexos WHERE id=$1', [id]);
  if(!anexo) return true;
  try {
    const { del } = obterBlob();
    await del(anexo.url, { token: process.env.BLOB_READ_WRITE_TOKEN });
  } catch(e){ console.error('falha ao apagar blob', e); }
  await consultar('DELETE FROM anexos WHERE id=$1', [id]);
  await registrar(eu.login, 'remove_foto', anexo.ocorrencia_id + ' ' + id);
  return true;
}

/** Apaga o que passou da retenção e não foi preservado. Usada pela tarefa diária. */
async function expurgar(agora = new Date()){
  const vencidos = await todas(
    'SELECT * FROM anexos WHERE preservado = false AND expira_em < $1', [agora]);
  let apagados = 0;
  const porRegistro = {};
  for(const a of vencidos){
    try {
      const { del } = obterBlob();
      await del(a.url, { token: process.env.BLOB_READ_WRITE_TOKEN });
    } catch(e){ console.error('falha ao apagar blob', a.id, e); }
    await consultar('DELETE FROM anexos WHERE id=$1', [a.id]);
    await registrar(null, 'retencao_foto', a.ocorrencia_id + ' ' + a.id);
    porRegistro[a.ocorrencia_id] = (porRegistro[a.ocorrencia_id] || 0) + 1;
    apagados++;
  }
  for(const [id, quantas] of Object.entries(porRegistro)) await marcarPurgadas(id, quantas, agora);
  return apagados;
}

/** Diz ao registro que a retenção levou imagens dele, e quantas.

    Faltava isto: o expurgo apagava o arquivo e a linha e deixava o registro afirmando
    que tinha foto. A tela pedia uma imagem que não existia mais e desenhava um quadro
    quebrado, sem explicação — o campo que explicaria era lido em três telas e nunca
    escrito em lugar nenhum.

    Guarda a data em ISO, não em texto já formatado: quem formata é o aparelho de quem
    lê, no fuso de quem lê. */
async function marcarPurgadas(ocorrenciaId, quantas, agora){
  const linha = await uma('SELECT dados FROM ocorrencias WHERE id=$1', [ocorrenciaId]);
  if(!linha) return;
  const oc = linha.dados || {};
  const antes = (oc.fotosPurgadas && Number(oc.fotosPurgadas.quantas)) || 0;
  oc.fotosPurgadas = { em: agora.toISOString(), quantas: antes + quantas };
  await consultar('UPDATE ocorrencias SET dados=$1 WHERE id=$2', [oc, ocorrenciaId]);
}

module.exports = async function handler(req, res){
  try {
    if(req.method === 'POST')        return res.status(200).json({ ok:true, dados: await enviar(req, res) });
    if(req.method === 'GET')         return await servir(req, res);
    if(req.method === 'DELETE')      return res.status(200).json({ ok:true, dados: await remover(req) });
    res.status(405).json({ ok:false, erro:'Método não suportado.', codigo:'metodo' });
  } catch(e){
    const http = e instanceof ErroApi ? e.http : 500;
    if(http >= 500) console.error('erro no anexo:', e);
    res.status(http).json({
      ok:false,
      erro: e instanceof ErroApi ? e.message : 'Falha no servidor.',
      codigo: e.codigo || 'erro'
    });
  }
};

module.exports.expurgar = expurgar;
module.exports.podeVer = podeVer;
module.exports.usarBlob = usarBlob;
module.exports.diasRetencao = diasRetencao;
module.exports.listarDe = listarDe;
module.exports.ajustarAnexo = ajustarAnexo;
