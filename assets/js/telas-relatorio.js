/* O que sai impresso. São dois documentos, porque são dois destinos:

   - Ficha interna: estrutura numerada, para o arquivo da escola.
   - Comunicado para a família: documento próprio, sem cadeia de ciência, sem escala
     de gravidade e sem numeração, com linha de assinatura.

   Sobre qualquer um deles corre a marca "sem identificar", ligada por padrão.
   Anonimizar não é um destino — é uma propriedade de cada destino.

   A anonimização anterior era de fachada: trocava os nomes na TABELA e imprimia a
   narrativa intacta logo abaixo. Um documento "sem identificar" saía com "Criança A"
   na tabela e "Paulo mordeu a mão de Tallita" no parágrafo seguinte. Agora a troca
   alcança os quatro campos de texto livre que vão ao papel — descrição, texto da
   família, acompanhamento e o parecer de cada ciência —, porque bastava um deles
   escapar para o documento inteiro deixar de proteger.

   O texto guardado no registro nunca muda: a substituição acontece ao desenhar. */

import { S, app, registrarTela, ir, toast, render, aluno, otimista } from './core.js';
import { Store } from './store.js';
import { escolha } from './escolha.js';
import { esc, SEAL, iniciais, dataCompleta, soData,
         posicaoNome, trocarNomes } from './util.js';
import { SEVL } from './vocabulario.js';
import { tipoDe, localDe, acompanhamento, citacoesDo, pendentesDo,
         contextoDeCitacoes, blocoCitacoes } from './telas-comum.js';

app.abrirFicha = id => {
  /* Nasce anonimizado: identificar é escolha deliberada, não o padrão.

     `nomeados` é quem sai NOMEADA — uma lista, e não uma criança só. Antes era um foco
     único e só no comunicado da família: na ficha interna era tudo ou nada, sem jeito
     de esconder duas e nomear a terceira. Vazio quer dizer ninguém nomeada, que é como
     a ficha interna sempre nasceu.

     Uma lista só, e não dois controles ("quem esconder" e "quem nomear"): são as duas
     faces da mesma escolha, e dois controles poderiam se contradizer. */
  S.ficha = { id, destino:'interna', semIdentificar:true, nomeados:[],
    /* Por imagem, e por documento: a chave é o id do anexo. Vazio quer dizer "como a
       imagem está marcada", que é de onde a escolha parte. */
    fotos:{}, mencoes:[] };
  ir('ficha');
};

app.fichaDestino = d => {
  S.ficha.destino = d;
  /* O comunicado da família sempre nomeou a criança daquela família: sem ninguém
     nomeado, ele falaria de "Criança A" para a própria casa dela. Então, ao entrar no
     comunicado sem escolha feita, a primeira envolvida entra nomeada — e dá para
     trocar, ou acrescentar. */
  if(d === 'familia' && !(S.ficha.nomeados || []).length){
    const o = S.ocs.find(x => x.id === S.ficha.id);
    const primeira = ((o && o.envolvidos) || [])[0];
    if(primeira && primeira.kid) S.ficha.nomeados = [primeira.kid];
  }
  render();
};
app.fichaAnonima = () => { S.ficha.semIdentificar = !S.ficha.semIdentificar; render(); };

/** Liga ou desliga o nome de uma criança neste documento. */
app.fichaNomeada = kid => {
  const n = S.ficha.nomeados || (S.ficha.nomeados = []);
  const i = n.indexOf(kid);
  if(i >= 0) n.splice(i, 1); else n.push(kid);
};

/** Esta criança sai nomeada? Com a marca desligada, todas saem. */
const nomeada = kid => !S.ficha.semIdentificar
  || (S.ficha.nomeados || []).includes(kid);

app.fichaFoto = id => {
  const o = S.ocs.find(x => x.id === S.ficha.id);
  const f = o && (o.fotos || []).find(x => x.id === id);
  if(!f) return;
  S.ficha.fotos = { ...(S.ficha.fotos || {}), [id]: !incluida(f) };
  render();
};

/* Confirmar aqui, e não só no formulário, porque dois casos chegam a esta tela sem
   resposta: o registro escrito antes desta versão, e o nome que era único quando foi
   escrito e ficou ambíguo depois — basta uma criança nova se matricular. A resposta
   fica no registro, e a troca entra na auditoria: quem gera um relatório decidiu de
   quem era o nome, e isso é decisão sobre dado de criança. */
app.fichaCitacao = async (forma, kid) => {
  const o = S.ocs.find(x => x.id === S.ficha.id);
  if(!o) return;
  S.ficha.mencoes = (S.ficha.mencoes || []).filter(m => m.forma !== forma)
    .concat([{ forma, kid: kid || '' }]);
  render();
  const mencoes = ((o.mencoes || []).filter(m => m.forma !== forma))
    .concat(S.ficha.mencoes.filter(m => m.forma === forma));
  await otimista(
    () => { o.mencoes = mencoes; },
    () => Store.salvarOcorrencia({ ...o, mencoes }, { novo:false }),
    kid ? 'Citação confirmada.' : 'Marcada como não sendo criança.'
  );
};

/** Protocolo legível: 20261117-4F3A. O id cru é base36 ("o1abc23de") e não diz nada a
    quem recebe o papel, nem permite referência por telefone. */
function protocolo(o){
  const d = new Date(o.quandoISO || o.criadoEm || Date.now());
  const ymd = isNaN(d) ? ''
    : `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2,'0')}${String(d.getDate()).padStart(2,'0')}`;
  return `${ymd}-${String(o.id || '').slice(-4).toUpperCase()}`;
}

const quandoFicha = o => o.quandoISO ? dataCompleta(o.quandoISO) : (o.quando || '—');

/** O relato que a família lê. Começa como a descrição interna e é revisado antes de
    imprimir; o original nunca é alterado. */
const textoFamilia = o => o.textoFamilia != null ? o.textoFamilia : (o.desc || '');

/* ================================================================ anonimização */

const rotuloPara = i => i < 26 ? 'Criança ' + String.fromCharCode(65 + i) : 'Criança ' + (i + 1);

/** Todo o texto livre que vai ao papel. É aqui que os nomes se escondiam. */
const textosDoRegistro = o => [
  o.desc, textoFamilia(o), acompanhamento(o),
  ...(o.chain || []).map(c => c.parecer)
].filter(Boolean).join('\n');

/** Quem vira o quê. Primeiro os envolvidos, na ordem do registro; depois quem mais a
    narrativa nomeia, na ordem em que aparece — uma testemunha citada de passagem
    vazaria tanto quanto um envolvido.

    A letra é dada pela posição no registro, mesmo para quem sai nomeado, para a ficha
    interna e o comunicado da mesma ocorrência não discordarem sobre quem é Criança B.

    Quem é citado sai de `citacoesDo`, o mesmo motor que o formulário usa: uma leitura
    só do texto, e o que a Miss confirmou ao escrever vale aqui. Antes cada tela lia o
    texto por conta própria, e era disso que vinha a terceira criança no relatório. */
function mapaDeNomes(o){
  const mapa = [];
  const vistos = new Set();

  for(const e of (o.envolvidos || [])){
    if(!e.kid || vistos.has(e.kid)) continue;
    vistos.add(e.kid);
    mapa.push({ kid:e.kid, nome:aluno(e.kid).nome, rotulo:rotuloPara(mapa.length),
                nomeada: nomeada(e.kid), citada:false });
  }

  for(const c of citacoesDo(textosDoRegistro(o), o, mencoesDa(o))){
    if(!c.kid || vistos.has(c.kid)) continue;
    vistos.add(c.kid);
    /* Quem só é citada na narrativa também pode ser nomeada ou escondida: é um nome de
       criança no papel, e a decisão é a mesma. */
    mapa.push({ kid:c.kid, nome:aluno(c.kid).nome, rotulo:rotuloPara(mapa.length),
                nomeada: nomeada(c.kid), citada:true, motivo:c.motivo });
  }

  return mapa;
}

/** As respostas guardadas no registro, mais as dadas agora nesta tela.

    A tela precisa das duas: o registro antigo não tem resposta nenhuma, e um nome que
    era único quando foi escrito pode ter ficado ambíguo depois — basta uma criança
    nova se matricular. O que for respondido aqui fica em S.ficha até ser gravado. */
const mencoesDa = o => ((o && o.mencoes) || []).concat(
  (S.ficha && S.ficha.mencoes) || []);

/** Troca os nomes pelos rótulos. Quem sai nomeado é pulado. */
/* O contexto vai junto: sem ele a troca escolheria sozinha entre duas crianças que
   dividem um sobrenome, e a confirmação da pessoa não valeria nada no papel. */
const anonimizar = (texto, mapa) => {
  const o = S.ocs.find(x => x.id === S.ficha.id);
  return trocarNomes(texto, (mapa || []).filter(p => !p.nomeada),
    contextoDeCitacoes(o, mencoesDa(o)));
};

/** Texto como vai ao papel. */
const comoSai = (txt, mapa) => S.ficha.semIdentificar ? anonimizar(txt, mapa) : txt;

/** Como o texto vai sair, mostrado antes de gerar o PDF.

    O campo onde se escreve continua com os nomes reais, porque é ele que fica
    guardado: trocar o conteúdo dele apagaria os nomes para sempre e a versão
    identificada do relatório deixaria de existir. Então a troca aparece aqui ao
    lado, marcada como prévia, sem precisar rolar até o documento inteiro. */
function previaSemNomes(txt, mapa){
  if(!S.ficha.semIdentificar) return '';
  const saida = anonimizar(txt, mapa);
  if(!String(txt || '').trim()) return '';
  return `<div class="previa">
    <p class="sec-label" style="margin:0 0 6px">Como vai sair, sem identificar</p>
    <p style="margin:0">${esc(saida)}</p>
  </div>`;
}

/** Nome de uma criança no documento. */
function nomeNaFicha(kid, mapa){
  if(!S.ficha.semIdentificar) return aluno(kid).nome;
  const p = mapa.find(x => x.kid === kid);
  if(!p) return aluno(kid).nome;
  return p.nomeada ? p.nome : p.rotulo;
}

/** A turma só aparece quando os nomes aparecem: turma somada a data identifica. */
const mostraTurma = () => !S.ficha.semIdentificar;

/* ================================================================ avisos da tela */

/** Com a marca ligada a troca é automática; este aviso só serve quando ela está
    desmarcada e o texto da família cita outra criança. */
function avisoVazamento(o, texto){
  if(S.ficha.semIdentificar) return '';
  const alvo = String(texto || '');
  const nomes = (o.envolvidos || [])
    .filter(e => !nomeada(e.kid))
    .map(e => aluno(e.kid).nome)
    .filter(nome => nome && posicaoNome(alvo, nome) >= 0);
  if(!nomes.length) return '';
  return `<div class="notice alert"><span class="ic">!</span><div>
    O texto cita <b>${nomes.map(esc).join('</b>, <b>')}</b>.</div></div>`;
}

app.checarFamilia = () => {
  const o = S.ocs.find(x => x.id === S.ficha.id);
  const campo = document.getElementById('f-familia');
  const alvo = document.getElementById('f-vaza');
  /* Atualiza só os blocos vizinhos: re-renderizar apagaria o que está sendo digitado
     — foi o que quebrou a busca de alunos no celular. */
  if(!o || !campo) return;
  if(alvo) alvo.innerHTML = avisoVazamento(o, campo.value);
  const previa = document.getElementById('f-previa');
  if(previa) previa.innerHTML = previaSemNomes(campo.value, mapaDeNomes(o));
  /* O texto da família é reescrito aqui, e pode trazer um nome que o registro não
     tinha. Sem este bloco a dúvida só apareceria no próximo desenho da tela — isto
     é, depois de o papel já estar pronto. */
  const duv = document.getElementById('f-nomes');
  if(duv) duv.innerHTML = blocoDeDuvida(o, campo.value);
};

/** O bloco que pergunta, olhando também o texto que está sendo digitado agora. */
const blocoDeDuvida = (o, textoAgora) => blocoCitacoes(
  pendentesDo([textosDoRegistro(o), String(textoAgora || '')].join('\n'), o, mencoesDa(o)),
  (forma, kid) => app.fichaCitacao(forma, kid));

/** Quem é quem. Fica na tela e só na tela: impressa, devolveria tudo o que a
    anonimização tirou. */
function legenda(mapa){
  if(!S.ficha.semIdentificar || !mapa.length) return '';
  return `<div>
    <p class="sec-label">Quem é quem</p>
    <div class="card flat"><dl class="kv">
      ${mapa.map(p => `<dt>${esc(p.nome)}</dt><dd>${p.nomeada
        ? 'nomeada no documento'
        : esc(p.rotulo) + (p.citada
            ? ' · citada na narrativa' + (p.motivo ? ' · ' + esc(p.motivo) : '')
            : '')}</dd>`).join('')}
    </dl></div>
  </div>`;
}

app.imprimirFicha = async () => {
  const o = S.ocs.find(x => x.id === S.ficha.id);
  const campo = document.getElementById('f-familia');
  if(o && S.ficha.destino === 'familia' && campo){
    const novo = campo.value.trim();
    if(novo !== String(textoFamilia(o)).trim()){
      /* O papel sai com o que está na tela, salve ou não: a impressão não pode ficar
         presa à rede. Se o registro não aceitar, a pessoa fica sabendo. */
      o.textoFamilia = novo;
      render();
      try { await Store.salvarOcorrencia(o); }
      catch { toast('O texto saiu no papel, mas não ficou salvo no registro.'); }
    }
  }
  if(typeof window.print !== 'function') return toast('Este navegador não oferece impressão.');
  window.print();
};

/* ---------------------------------------------------------------- anexos */

/** As imagens que PODEM entrar neste documento.

    No comunicado da família de uma criança, a imagem de OUTRA criança não é opção —
    não é "desmarcada por padrão", é indisponível. É a mesma régua do nome, e mais
    severa de propósito: uma fotografia identifica mais que um nome, e não existe
    rótulo "Criança B" que anonimize uma imagem. A foto do ocorrido, que não tem
    criança, segue disponível.

    Na ficha interna entram todas: ela não sai da escola. */
function fotosPossiveis(o){
  const todas = (o.fotos || []).filter(x => x && x.id);
  if(S.ficha.destino !== 'familia') return todas;
  return todas.filter(x => !x.kid || nomeada(x.kid));
}

/** Esta imagem vai neste documento? A marca gravada na imagem é o ponto de partida; o
    que se escolhe aqui vale para o documento que está sendo gerado. */
function incluida(f){
  const escolhido = (S.ficha.fotos || {})[f.id];
  return escolhido === undefined ? !!f.noRelatorio : !!escolhido;
}

const fotosDoDocumento = o => fotosPossiveis(o).filter(incluida);

function anexo(o, mapa){
  const fotos = fotosDoDocumento(o);
  if(!fotos.length) return '';
  return `<section class="ficha-anexo"><h2>Anexo</h2>
    ${fotos.map(f => {
      const url = Store.urlFoto(f.id);
      const quem = f.kid ? nomeNaFicha(f.kid, mapa) : 'do ocorrido';
      return url
        ? `<figure class="ficha-fig"><img class="ficha-img" src="${esc(url)}" alt="Registro fotográfico ${esc(quem)}">
             <figcaption>${esc(quem)}</figcaption></figure>`
        : `<p class="ficha-texto">1 fotografia ${esc(quem)}, arquivada no sistema.</p>`;
    }).join('')}</section>`;
}

/** Os interruptores, um por imagem disponível. */
function controleFotos(o){
  const todas = (o.fotos || []);
  if(!todas.length) return '';
  const possiveis = fotosPossiveis(o);
  const foraDeAlcance = todas.length - possiveis.length;
  return `<div><p class="sec-label">Imagens</p><div class="stack s8">
    ${possiveis.map(x => `<button class="switch" aria-pressed="${incluida(x)}"
      onclick="app.fichaFoto('${esc(x.id)}')">
      <span class="grow"><span style="display:block;font-size:13px;font-weight:600">${esc(x.kid ? aluno(x.kid).nome : 'Do ocorrido')}</span>
      <span class="fs11 muted">${incluida(x) ? 'vai no documento' : 'fica fora'}${
        x.noRegistro ? '' : ' · escondida no registro'}</span></span>
      <span class="track"></span></button>`).join('')}
    ${!possiveis.length
      ? `<p class="fs12 muted" style="margin:0">Nenhuma imagem pode entrar neste documento.</p>` : ''}
    ${foraDeAlcance ? `<p class="fs11 muted" style="margin:0">${foraDeAlcance === 1
      ? 'Uma imagem é de outra criança e não entra num comunicado de família.'
      : esc(String(foraDeAlcance)) + ' imagens são de outras crianças e não entram num comunicado de família.'}</p>` : ''}
  </div></div>`;
}

/* ---------------------------------------------------------------- ficha interna */
function fichaInterna(o, mapa){
  const envolvidos = o.envolvidos || [];
  let n = 0;
  const sec = () => ++n;

  return `<article class="ficha">
    <header class="ficha-topo">
      <div class="ficha-selo">${SEAL}</div>
      <div>
        <h1>Registro interno de ocorrência</h1>
        <p>${esc(S.escola.nome || '')}${S.escola.nome ? ' · ' : ''}nº ${esc(protocolo(o))}</p>
      </div>
    </header>

    <section>
      <h2>${sec()} · Identificação</h2>
      <dl class="ficha-kv">
        <dt>Categoria</dt><dd>${esc(o.categoria || '—')}</dd>
        <dt>Tipo</dt><dd>${esc(tipoDe(o))}</dd>
        <dt>Gravidade</dt><dd>${esc(SEVL[o.sev] || '—')}</dd>
        <dt>Data e hora do ocorrido</dt><dd>${esc(quandoFicha(o))}</dd>
        <dt>Local</dt><dd>${esc(localDe(o))}</dd>
        <!-- Os dois horários, sempre, e não só quando diferem muito: esta é a ficha
             que fica no arquivo da escola, e quem a ler meses depois não tem como
             perguntar se aquele horário era o do fato ou o do lançamento. -->
        <dt>Lançado no sistema</dt><dd>${esc(o.criadoEm ? dataCompleta(o.criadoEm) : '—')}</dd>
        <dt>Registrado por</dt><dd>${esc(o.autor)}</dd>
        <dt>Origem</dt><dd>${o.presenciou ? 'Presenciado por quem registrou'
          : 'Relato de ' + esc((o.informante && o.informante.nome) || '—') +
            ((o.informante && o.informante.canal) ? ' · ' + esc(o.informante.canal) : '')}</dd>
      </dl>
    </section>

    <section>
      <h2>${sec()} · Crianças envolvidas</h2>
      <table class="ficha-tab">
        <thead><tr><th>Criança</th><th>Papel</th><th>Condição</th><th>Lesão</th></tr></thead>
        <tbody>${envolvidos.map(e => `<tr>
          <td>${esc(nomeNaFicha(e.kid, mapa))}${mostraTurma() && aluno(e.kid).turma
            ? `<br><span class="ficha-sub">Turma ${esc(aluno(e.kid).turma)}</span>` : ''}</td>
          <td>${esc(e.papel || '—')}</td>
          <td>${esc(e.cond || '—')}</td>
          <td>${esc(e.lesao || '—')}</td>
        </tr>`).join('')}</tbody>
      </table>
    </section>

    <section>
      <h2>${sec()} · Descrição do ocorrido</h2>
      <p class="ficha-texto">${esc(comoSai(o.desc, mapa))}</p>
    </section>

    <section>
      <h2>${sec()} · Providências e intervenções</h2>
      ${(o.prov || []).length
        ? `<ul class="ficha-lista">${o.prov.map(p => `<li>${esc(p)}</li>`).join('')}</ul>`
        : '<p class="ficha-texto">Nenhuma providência registrada.</p>'}
    </section>

    <!-- "Comunicação e acompanhamento" virou só "Acompanhamento": comunicação com a
         família deixou de ser registrada pelo sistema, e o título prometia um campo
         que não existe mais. -->
    ${acompanhamento(o) ? `<section><h2>${sec()} · Acompanhamento</h2>
      <p class="ficha-texto">${esc(comoSai(acompanhamento(o), mapa))}</p></section>` : ''}

    <section>
      <h2>${sec()} · Ciência</h2>
      <table class="ficha-tab">
        <thead><tr><th>Nível</th><th>Situação</th><th>Parecer</th></tr></thead>
        <tbody>${(o.chain || []).map(c => `<tr>
          <td>${esc(c.nivel)}</td>
          <td>${c.st === 'ok'
            ? (c.quandoISO ? 'Ciência em ' + esc(dataCompleta(c.quandoISO))
               : c.quando ? 'Ciência em ' + esc(c.quando) : 'Ciência dada')
            : 'Pendente'}</td>
          <td>${esc(comoSai(c.parecer, mapa) || '—')}</td>
        </tr>`).join('')}</tbody>
      </table>
    </section>

    ${anexo(o, mapa)}

    <footer class="ficha-rodape">
      <p>Emitido em ${esc(dataCompleta(new Date().toISOString()))} · ${S.ficha.semIdentificar
        ? 'crianças não identificadas' : 'crianças identificadas'}.</p>
      <p>Documento interno, de acesso restrito aos profissionais autorizados.</p>
    </footer>
  </article>`;
}

/* ---------------------------------------------------------------- família */
function comunicadoFamilia(o, mapa){
  const envolvidos = o.envolvidos || [];
  /* De quem o comunicado fala: as nomeadas, na ordem do registro. Sem ninguém
     nomeada, a primeira envolvida, que sai como rótulo — o documento continua
     existindo, só não identifica. */
  const alvos = envolvidos.filter(e => nomeada(e.kid));
  const dela = (alvos.length ? alvos : envolvidos.slice(0, 1));
  const condicaoDe = e => [e.cond, e.lesao].filter(x => x && x !== '—').join(' · ');
  const condicao = dela.length === 1 ? condicaoDe(dela[0]) : '';

  return `<article class="ficha">
    <header class="ficha-topo">
      <div class="ficha-selo">${SEAL}</div>
      <div>
        <h1>Comunicado de ocorrência</h1>
        <p>${esc(S.escola.nome || '')}${S.escola.nome ? ' · ' : ''}nº ${esc(protocolo(o))}</p>
      </div>
    </header>

    <dl class="ficha-kv">
      ${dela.length === 1
        ? `<dt>Criança</dt><dd>${esc(dela[0] && dela[0].kid ? nomeNaFicha(dela[0].kid, mapa) : '—')}</dd>`
        : `<dt>Crianças</dt><dd>${dela.map(e => esc(nomeNaFicha(e.kid, mapa))
            + (condicaoDe(e) ? ' — ' + esc(condicaoDe(e)) : '')).join('<br>')}</dd>`}
      ${condicao ? `<dt>Condição</dt><dd>${esc(condicao)}</dd>` : ''}
      <dt>Data e hora</dt><dd>${esc(quandoFicha(o))}</dd>
      <dt>Local</dt><dd>${esc(localDe(o))}</dd>
    </dl>

    <section>
      <h2>O que aconteceu</h2>
      <p class="ficha-texto">${esc(comoSai(textoFamilia(o), mapa)) || '—'}</p>
    </section>

    <section>
      <h2>O que a escola fez</h2>
      ${(o.prov || []).length
        ? `<ul class="ficha-lista">${o.prov.map(p => `<li>${esc(p)}</li>`).join('')}</ul>`
        : '<p class="ficha-texto">—</p>'}
    </section>

    ${acompanhamento(o) ? `<section><h2>Acompanhamento</h2>
      <p class="ficha-texto">${esc(comoSai(acompanhamento(o), mapa))}</p></section>` : ''}

    ${anexo(o, mapa)}

    <footer class="ficha-rodape">
      <p>Registrado por ${esc(o.autor)} · emitido em ${esc(soData(new Date().toISOString()))}</p>
      <div class="ficha-assina"><span></span><p>Assinatura do responsável</p></div>
    </footer>
  </article>`;
}

/* ---------------------------------------------------------------- tela */
registrarTela('ficha', () => {
  const o = S.ocs.find(x => x.id === S.ficha.id);
  if(!o) return `<div class="empty"><div class="big">Registro não encontrado</div></div>`;
  const f = S.ficha;
  const envolvidos = o.envolvidos || [];
  const mapa = mapaDeNomes(o);

  const controles = `
    <div class="naoimprime stack s18">
      <div>
        <p class="sec-label">Para quem é</p>
        <div class="chips">
          <button class="chip" aria-pressed="${f.destino === 'interna'}"
            onclick="app.fichaDestino('interna')">Uso interno</button>
          <button class="chip" aria-pressed="${f.destino === 'familia'}"
            onclick="app.fichaDestino('familia')">Para a família</button>
        </div>
      </div>

      <!-- O texto dizia "só a criança da família é nomeada", e deixou de ser verdade
           quando a escolha passou a ser por criança: quem decide é a lista abaixo. -->
      <button class="switch" aria-pressed="${f.semIdentificar}" onclick="app.fichaAnonima()">
        <span class="grow"><span style="display:block;font-size:13px;font-weight:600">Sem identificar</span>
        <span class="fs11 muted">Nomes trocados por Criança A, B, C…</span></span>
        <span class="track"></span></button>

      <!-- Quem é nomeada: lista múltipla, nos DOIS documentos. Tirar da lista esconde,
           escolher nomeia — as duas faces da mesma escolha num controle só. As opções
           vêm do mapa, que é exatamente quem este documento pode nomear ou esconder:
           as envolvidas e as citadas na narrativa. -->
      ${f.semIdentificar && mapa.length ? escolha({
          id:'nomeadas', rotulo:'Quem é nomeada', multipla:true,
          /* Escolhida sai da lista: ela passa a ser uma marca acima do campo, e é no ×
             dela que se desfaz. Na lista, tocar no nome já escolhido desmarcaria — o
             contrário do que o toque sugere. */
          escondeEscolhidas:true,
          vazioTudoEscolhido:'Todas as crianças já estão nomeadas.',
          opcoes: mapa.map(p => ({ valor:p.kid, nome:p.nome,
            sub: p.citada ? 'citada na narrativa' : '', ini: iniciais(p.nome) })),
          valor: (f.nomeados || []).slice(),
          /* Só "Ninguém": o interruptor logo acima já diz no que dá. A regra estava
             escrita três vezes na mesma tela — aqui, no subtítulo e na legenda. */
          placeholder:'Ninguém',
          aoEscolher:k => app.fichaNomeada(k) }) : ''}

      ${f.destino === 'familia' && (f.nomeados || []).length > 1
        ? `<div class="notice alert"><span class="ic">!</span><div>
            Vai nomear <b>${(f.nomeados || []).length} crianças</b>: uma família verá o
            nome de criança de outra.</div></div>`
        : ''}

      <div id="f-nomes">${blocoDeDuvida(o, f.destino === 'familia' ? textoFamilia(o) : '')}</div>

      ${legenda(mapa)}

      ${f.destino === 'familia' ? `<div class="field">
        <label for="f-familia">O que aconteceu</label>
        <textarea class="input" id="f-familia" rows="5"
          spellcheck="true" autocorrect="on" autocapitalize="sentences"
          oninput="app.checarFamilia()">${esc(textoFamilia(o))}</textarea>
        <div id="f-vaza" style="margin-top:8px">${avisoVazamento(o, textoFamilia(o))}</div>
        <div id="f-previa">${previaSemNomes(textoFamilia(o), mapa)}</div>
      </div>` : `<div class="field">
        <label>O que aconteceu</label>
        <p class="fs13" style="margin:0 0 8px;white-space:pre-wrap">${esc(o.desc || '—')}</p>
        ${previaSemNomes(o.desc, mapa)}
      </div>`}

      ${controleFotos(o)}

      <button class="btn" onclick="app.imprimirFicha()">Gerar PDF</button>
    </div>`;

  return `<div class="stack s18">${controles}${
    f.destino === 'familia' ? comunicadoFamilia(o, mapa) : fichaInterna(o, mapa)}</div>`;
});
