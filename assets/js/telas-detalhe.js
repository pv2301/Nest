/* O registro aberto: a ocorrência inteira, a foto, e as ações de quem a recebe —
   dar ciência, devolver para correção, mudar a gravidade. */

import { S, app, registrarTela, ir, render, rodape, toast, otimista, filaDe, aluno,
         voltarPara } from './core.js';
import { Store } from './store.js';
import { podeCorrigir, podeDevolver, devolucaoAberta, MOTIVO_MIN,
         RETENCAO_FOTO_DIAS } from './regras.mjs';
import { esc, quandoLegivel, soData, iniciais, ICON, svgIc } from './util.js';
import { CONFIG } from '../../config.js';
import { SEVL } from './vocabulario.js';
import { localDe, quandoDoisTextos, acompanhamento, sevTag, statusPill, tipoDe,
         vazio } from './telas-comum.js';
import { dialogoRemocao } from './telas-auditoria.js';
import { escolha } from './escolha.js';

/* ---------------------------------------------------------------- anexos */

/* Uma imagem por criança envolvida, mais a do ocorrido, cada uma com o seu
   interruptor. Antes era uma foto só para o registro inteiro, sem dono: com duas
   crianças não havia como dizer de quem era a marca.

   Escondida não é protegida, e o texto não promete que seja: quem pode abrir o
   registro pode ligar de volta, e a imagem continua saindo por foto.js, que confere a
   sessão e registra cada leitura no log. O que o interruptor decide é o que aparece de
   entrada — e, no relatório, o que vai ao papel. */
const nomeDaFoto = f => f.kid ? aluno(f.kid).nome : 'Do ocorrido';

function umaFoto(o, f){
  const gestao = S.conta.papel === 'gestao';
  const url = Store.urlFoto(f.id);
  return `<div class="card flat stack s8">
    <div class="row"><b class="fs13 grow">${esc(nomeDaFoto(f))}</b>
      ${f.preservado ? '<span class="pill">preservada</span>' : ''}</div>
    ${f.noRegistro
      ? (url ? `<div class="fotobox"><img src="${esc(url)}" alt="Imagem de ${esc(nomeDaFoto(f))}" loading="lazy"></div>`
             : `<div class="photo">Imagem arquivada no sistema</div>`)
      : `<div class="photo">Escondida neste registro</div>`}
    <button class="switch" aria-pressed="${!!f.noRegistro}"
      onclick="app.mostrarFoto('${esc(o.id)}','${esc(f.id)}',${!f.noRegistro})">
      <!-- Sem subtítulo: "Quem abrir o registro vê a imagem" era o rótulo dito outra
           vez, e com três imagens eram três linhas. -->
      <span class="grow"><span style="display:block;font-size:13px;font-weight:600">Exibir no registro</span></span>
      <span class="track"></span></button>
    ${gestao ? `<button class="btn ghost sm" style="width:100%"
      onclick="app.preservar('${esc(o.id)}','${esc(f.id)}',${!f.preservado})">${f.preservado
        ? `Voltar à retenção de ${RETENCAO_FOTO_DIAS} dias`
        : 'Preservar (fora da exclusão automática)'}</button>` : ''}
  </div>`;
}

function blocoAnexos(o){
  const fotos = o.fotos || [];
  const purgadas = o.fotosPurgadas;
  if(!fotos.length && !purgadas && !o.foto) return '';
  return `<div><p class="sec-label">Imagens</p><div class="stack s8">
    ${fotos.map(f => umaFoto(o, f)).join('')}
    ${purgadas ? `<div class="photo" style="border-style:solid">${purgadas.quantas === 1
        ? '1 imagem apagada' : esc(String(purgadas.quantas)) + ' imagens apagadas'
      } pela retenção em ${esc(soData(purgadas.em))}</div>` : ''}
    ${!fotos.length && !purgadas
      ? `<div class="photo">O registro foi marcado com foto, mas não há imagem anexada.</div>` : ''}
  </div></div>`;
}

/* ------------------------------------------------------------- devolução */

/* Motivos prontos para o toque único. A caixa continua aberta: estes cobrem o
   comum, e o que não é comum é justamente o que precisa ser escrito. */
const MOTIVOS_DEVOLUCAO = ['Falta descrever o ocorrido', 'A gravidade não confere',
  'Falta uma criança envolvida', 'Falta o local', 'A imagem não está legível'];

/** O aviso de que o registro voltou, com quem devolveu, quando e o que pediu.

    Aparece para quem abrir o registro, não só para a autora: quem devolveu precisa
    ver o próprio pedido, e a gestão precisa saber por que o registro parou.

    O botão de corrigir vem dentro: avisar e deixar a pessoa procurar na tela o que
    fazer é metade do aviso. */
function avisoDevolucao(o){
  if(!devolucaoAberta(o)) return '';
  const d = o.devolucao;
  const eu = podeCorrigir(S.conta, o);
  return `<div class="notice volta" id="aviso-devolucao"><span class="ic">&#8617;</span><div class="grow">
    <b>Devolvido para correção</b>
    <p class="fs12" style="margin:4px 0 0">${esc(d.porNome || 'A gestão')} devolveu
      ${esc(quandoLegivel(d.em))} e pediu:</p>
    <p class="fs13" style="margin:6px 0 0;padding:8px 10px;background:var(--surface);border-radius:9px;color:var(--fg)">${esc(d.motivo)}</p>
    ${eu ? `<button class="btn sm" style="width:100%;margin-top:10px"
      onclick="app.corrigirRegistro('${esc(o.id)}')">Corrigir registro</button>` : ''}
  </div></div>`;
}

/** O pedido do motivo, no mesmo desenho do de remoção: cartão embutido, motivos
    prontos, caixa aberta e o erro no lugar. */
function dialogoDevolucao(o){
  const r = S.devolucao;
  return `<div class="card lift stack s8" style="border-color:var(--g3)">
    <p class="sec-label" style="margin:0">Devolver o registro #${esc(o.id)}</p>
    <p class="fs12 muted" style="margin:0">Volta para ${esc(String(o.autor).split(' ')[0])}
      corrigir, com o que você escrever aqui. Sai da sua fila até a correção chegar.</p>
    <div class="chips">${MOTIVOS_DEVOLUCAO.map(m => `<button class="chip sm"
      aria-pressed="${r.motivo === m}" onclick="app.motivoDevolucaoPronto('${esc(m)}')">${esc(m)}</button>`).join('')}</div>
    <div class="field">
      <label for="dev-motivo">O que precisa ser ajustado</label>
      <textarea class="input" id="dev-motivo" rows="3" spellcheck="true"
        autocapitalize="sentences" oninput="app.motivoDevolucaoDigitado(this.value)">${esc(r.motivo || '')}</textarea>
      ${r.erro ? `<p class="erromsg">${esc(r.erro)}</p>` : ''}
    </div>
    <div class="row" style="gap:8px">
      <button class="btn ghost sm" style="flex:1" onclick="app.fecharDevolucao()">Cancelar</button>
      <button class="btn sm" style="flex:1" ${r.enviando ? 'disabled' : ''}
        onclick="app.confirmarDevolucao()">${r.enviando ? 'Devolvendo…' : 'Devolver'}</button>
    </div>
  </div>`;
}

app.pedirDevolucao = id => {
  /* A caixa de parecer fica logo acima do botão, e quem já escreveu ali o que
     precisa de ajuste não deve ter de escrever outra vez — era justamente por ali
     que o texto se perdia antes. */
  const par = (document.getElementById('d-par') || {}).value || '';
  S.devolucao = { id, motivo: par.trim() };
  render();
};
app.fecharDevolucao = () => { S.devolucao = null; render(); };
app.motivoDevolucaoPronto = m => { S.devolucao.motivo = m; S.devolucao.erro = ''; render(); };
/* Sem render: redesenhar a cada tecla tiraria o foco do campo. Por isso o aviso de
   erro sai à mão daqui — senão ele continuaria dizendo "escreva o que precisa ser
   ajustado" enquanto a pessoa escreve exatamente isso, até o próximo redesenho. */
app.motivoDevolucaoDigitado = v => {
  S.devolucao.motivo = v;
  if(S.devolucao.erro && v.trim()){
    S.devolucao.erro = '';
    const aviso = document.querySelector('#dev-motivo ~ .erromsg');
    if(aviso) aviso.remove();
  }
};

app.confirmarDevolucao = async () => {
  const r = S.devolucao; if(!r) return;
  const campo = document.getElementById('dev-motivo');
  const motivo = String((campo && campo.value) || r.motivo || '').trim();
  /* A mesma regra que o servidor cobra, cobrada aqui antes da viagem. Quem manda
     na regra é o servidor: este teste só poupa a ida. */
  if(motivo.length < MOTIVO_MIN){
    r.erro = 'Escreva o que precisa ser ajustado — é o que a pessoa vai ler.';
    r.motivo = motivo;
    return render();
  }
  r.enviando = true; render();
  try {
    const novo = await Store.devolverOcorrencia(r.id, motivo, S.conta);
    const i = S.ocs.findIndex(x => x.id === r.id);
    if(i >= 0) S.ocs[i] = novo;
    S.devolucao = null; S.detalhe = null;
    voltarPara('ciencia');
    toast('Devolvido a ' + String(novo.autor || '').split(' ')[0] + ' para correção');
  } catch(e){
    r.enviando = false;
    r.erro = e.message;
    render();
  }
};

/* ---------------------------------------------------------------- detalhe */

registrarTela('detalhe', () => {
  const o = S.ocs.find(x => x.id === S.detalhe), u = S.conta;
  if(!o) return vazio('Registro não encontrado', 'Ele pode ter sido removido.');
  const souDestino = filaDe(u).some(x => x.id === o.id);

  return `<div class="stack s18">
    <div>
      <div class="row" style="gap:8px;margin-bottom:7px;flex-wrap:wrap">${sevTag(o.sev)}${statusPill(o)}${o.duas ? '<span class="pill">2 turmas</span>' : ''}${o.demo ? '<span class="pill demo">demonstração</span>' : ''}</div>
      <h1 style="font-size:19px">${esc(tipoDe(o))}</h1>
      <p class="fs12 muted" style="margin:4px 0 0">#${esc(o.id)} · ${esc(o.categoria || '—')} · ${esc(localDe(o))} · ${esc(quandoDoisTextos(o))}</p>
      <p class="fs12 muted" style="margin:2px 0 0">Registrado por ${esc(o.autor)}${o.presenciou
        ? ' · presenciou'
        : ' · informada por ' + esc((o.informante && o.informante.nome) || 'terceiros') + ((o.informante && o.informante.canal) ? ' (' + esc(o.informante.canal) + ')' : '')}</p>
    </div>

    ${avisoDevolucao(o)}

    <div><p class="sec-label">Crianças envolvidas</p><div class="stack s8">
      ${(o.envolvidos || []).map(e => `<div class="card flat">
        <div class="row" style="margin-bottom:6px"><span class="avatar sm">${esc(iniciais(aluno(e.kid).nome))}</span>
          <b class="fs13 grow">${esc(aluno(e.kid).nome)}</b><span class="pill">${esc(e.papel || '—')}</span></div>
        <div class="fs12 muted">Turma ${esc(e.turma || aluno(e.kid).turma || '—')} · ${esc(e.cond)}${e.lesao ? ' · marca em ' + esc(e.lesao) : ''}</div>
      </div>`).join('')}</div></div>

    <div><p class="sec-label">Descrição</p><p class="fs13" style="margin:0">${esc(o.desc)}</p></div>

    ${(o.prov || []).length ? `<div><p class="sec-label">Providências</p><div class="chips">
      ${o.prov.map(p => `<span class="pill">${esc(p)}</span>`).join('')}</div></div>` : ''}

    ${blocoAnexos(o)}

    <div><p class="sec-label">Cadeia de ciência</p><div class="chain">
      ${(o.chain || []).map((c, i) => `<div class="node ${c.st}">
        <div class="gut"><div class="dot ${c.st === 'ok' ? 'ok' : c.st === 'now' ? 'now' : c.st === 'volta' ? 'volta' : ''}">${c.st === 'ok' ? '&check;' : i+1}</div>${i < o.chain.length-1 ? `<div class="line ${c.st === 'ok' ? 'done' : ''}"></div>` : ''}</div>
        <div class="body"><b class="fs13">${esc(c.nivel)}</b>
          <div class="fs11 muted">${c.st === 'ok'
            ? 'Ciência em ' + esc(c.quandoISO ? quandoLegivel(c.quandoISO) : c.quando)
            : c.st === 'volta' ? 'Devolveu para correção'
            : c.st === 'now' ? 'Aguardando' : 'Na fila'}</div>
          ${c.parecer ? `<p class="fs12" style="margin:6px 0 0;padding:8px 10px;background:var(--surface-2);border-radius:9px">${esc(c.parecer)}</p>` : ''}
        </div></div>`).join('')}</div></div>

    ${acompanhamento(o) ? `<div class="notice info"><span class="ic">◆</span><div><b>Acompanhamento:</b> ${esc(acompanhamento(o))}</div></div>` : ''}

    <button class="btn soft" onclick="app.abrirFicha('${esc(o.id)}')">
      ${svgIc(ICON.exportar).replace('<svg','<svg width="17" height="17"')} Gerar relatório</button>

    ${podeCorrigir(S.conta, o) && !devolucaoAberta(o)
      ? `<button class="btn ghost" onclick="app.corrigirRegistro('${esc(o.id)}')">Corrigir registro</button>`
      : (o.autorLogin === u.login && !devolucaoAberta(o)
        ? `<p class="fs11 muted center" style="margin:0">Registro travado pela ciência.</p>` : '')}

    ${souDestino ? `<div class="card lift stack s8" style="border-color:var(--accent-text)">
      <p class="sec-label" style="margin:0">Sua ciência</p>
      <div><p class="fs12 muted" style="margin:0 0 6px">Confirme ou corrija a gravidade</p>
        <!-- Campo com lista, como todo campo de formulário desde que a escola pediu um
             controle só. A escala de cor vai na classe de cada opção: aqui a cor é a
             informação, e ler "3" sem o tom perderia o "quanto mais escuro, mais
             sério". (Sem acento grave neste comentário: ele vive dentro de um template
             literal, e um acento grave fecharia a string.) -->
        ${escolha({ id:'sev-ciencia', placeholder:'Confirmar a gravidade', busca:false,
          opcoes:[1,2,3,4].map(n => ({ valor:String(n), nome:`${n} · ${SEVL[n]}`,
                                       classe:`sev n${n}` })),
          valor:String(o.sev || ''),
          aoEscolher:v => app.mudarSev(o.id, Number(v)) })}</div>
      <div class="field"><label for="d-par">Parecer ou orientação (opcional)</label>
        <textarea class="input" id="d-par" style="min-height:66px" placeholder="Volta visível para quem registrou." spellcheck="true" autocorrect="on" autocapitalize="sentences"></textarea></div>
      <button class="btn" onclick="app.darCiencia('${esc(o.id)}')">&check; Dar ciência</button>
      ${podeDevolver(u, o) ? `<button class="btn ghost" onclick="app.pedirDevolucao('${esc(o.id)}')">Devolver para correção</button>` : ''}
    </div>` : ''}

    ${S.devolucao && S.devolucao.id === o.id ? dialogoDevolucao(o) : ''}

    ${u.papel === 'gestao' ? (S.remocao && S.remocao.id === o.id
      ? dialogoRemocao()
      : `<button class="btn ghost" onclick="app.pedirRemocao('${esc(o.id)}')">Remover este registro</button>`) : ''}

    ${rodape()}
  </div>`;
});

/* O registro já está alterado em memória: basta gravá-lo. Buscar tudo de novo aqui
   custava mais de 12 segundos por causa das idas ao Apps Script. */
/* O parâmetro se chamava `voltarPara`, o mesmo nome da função de navegação que agora
   vem de core.js — e sombrearia o import aqui dentro. Ele guarda o NOME da tela, não a
   ação, então passa a dizer isso. */
function salvar(o, msg, telaDeVolta){
  return otimista(
    () => { if(telaDeVolta){ S.detalhe = null; voltarPara(telaDeVolta); } },
    () => Store.salvarOcorrencia(o),
    msg
  );
}

app.mudarSev = (id, n) => {
  const o = S.ocs.find(x => x.id === id); if(!o) return;
  o.sev = n; salvar(o, 'Gravidade ajustada para nível ' + n);
};

app.darCiencia = id => {
  const o = S.ocs.find(x => x.id === id), u = S.conta; if(!o) return;
  const par = (document.getElementById('d-par') || {}).value || '';
  const i = o.chain.findIndex(c => c.st === 'now'); if(i < 0) return;
  o.chain[i].st = 'ok';
  /* Guarda o instante, não o texto: "Hoje, 22:47" gravado em texto continuava dizendo
     "Hoje" meses depois, na tela e no papel. */
  o.chain[i].quandoISO = new Date().toISOString();
  o.chain[i].quando = quandoLegivel(o.chain[i].quandoISO);
  if(par.trim()) o.chain[i].parecer = par.trim();
  const prox = o.chain.findIndex(c => c.st === 'wait');
  if(prox >= 0){ o.chain[prox].st = 'now'; o.status = 'aguarda_miss'; }
  else {
    o.status = u.papel === 'gestao' ? 'acompanhamento' : 'concluido';
    if(u.papel === 'gestao') o.acomp = 'Definir encaminhamento · ' + u.curto;
  }
  salvar(o, prox >= 0 ? 'Ciência registrada. Segue para ' + o.chain[prox].nivel.split(' (')[0]
    : 'Ciência registrada. ' + (u.papel === 'gestao' ? 'Registro em acompanhamento' : 'Registro concluído'), 'ciencia');
};

/* A marca fica na imagem, no banco, e não no JSON do registro: é lá que o expurgo
   diário olha. Enquanto `preservado` vivia no registro, o botão mudava o texto da tela
   e a imagem era apagada na data de sempre. */
function ajustarAnexo(id, fotoId, patch, msg){
  const o = S.ocs.find(x => x.id === id); if(!o) return;
  return otimista(
    () => { o.fotos = (o.fotos || []).map(f => f.id === fotoId ? { ...f, ...patch } : f); },
    () => Store.ajustarAnexo(id, fotoId, patch),
    msg
  );
}

app.mostrarFoto = (id, fotoId, v) => ajustarAnexo(id, fotoId, { noRegistro: v },
  v ? 'Imagem exibida no registro' : 'Imagem escondida neste registro');

app.preservar = (id, fotoId, v) => ajustarAnexo(id, fotoId, { preservado: v },
  v ? 'Imagem fora da exclusão automática'
    : `Imagem de volta à retenção de ${RETENCAO_FOTO_DIAS} dias`);
