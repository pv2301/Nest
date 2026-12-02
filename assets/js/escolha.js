/* Seleção: um controle só para todo campo de formulário — o que abre lista.

   Era por contagem de opções: até 3 segmentado, 4 chips, 5 ou mais campo com lista,
   seguindo Material 3 e o guia da Apple. A escola pediu o contrário, e a razão é boa:
   com controles diferentes a cada campo, o formulário parecia feito de pedaços, e
   quem preenche de pé tem de reaprender onde tocar em cada passo. Um controle só se
   aprende uma vez.

   O preço, dito sem maquiar: "Presenciei / Fui informada" e a gravidade passam de um
   toque para dois. Foi uma troca escolhida — uniformidade por um toque.

   Segmentado e chips continuam aqui, para quem pedir por `forcar`: as três guias da
   Visão geral são navegação, não campo, e ali ver as três de uma vez é o valor.

   Regra que não se quebra: digitar na busca NÃO redesenha a tela, reescreve só as
   opções. Redesenhar destrói o campo em foco e derruba o teclado preditivo.

   A lista abre no fluxo, empurrando o conteúdo, em vez de flutuar: flutuando seria
   cortada pelo recorte de rolagem. */

import { S, app, render, posRender } from './core.js';
import { esc, semAcento, ICON, svgIc } from './util.js';

/* Configuração de cada controle desenhado: os handlers globais só recebem strings
   pelo onclick, então precisam reencontrar o resto aqui. Recriado a cada render. */
const CAMPOS = {};

const normaliza = ops => (ops || [])
  .filter(Boolean)
  .map(o => typeof o === 'string' ? { valor:o, nome:o } : o);

const chave = s => semAcento(String(s ?? '')).toLowerCase();

/* "Contém", não borda de palavra: quem digita "ali" espera achar "Alice". */
const filtra = (lista, q) => !String(q || '').trim() ? lista
  : lista.filter(o => chave(o.nome).includes(chave(q)) || chave(o.sub).includes(chave(q)));

const selecionados = cfg => cfg.multipla ? (cfg.valor || []) : (cfg.valor ? [cfg.valor] : []);

/* ---------------------------------------------------------------- rótulo e erro */
const rotuloHTML = cfg => cfg.rotulo
  ? `<p class="sec-label" id="lab-${esc(cfg.id)}">${esc(cfg.rotulo)}</p>` : '';

const erroHTML = cfg => cfg.erro
  ? `<p class="erromsg" id="err-${esc(cfg.id)}">${esc(cfg.erro)}</p>` : '';

const aria = cfg => `${cfg.rotulo ? `aria-labelledby="lab-${esc(cfg.id)}"` : ''}
  ${cfg.erro ? `aria-invalid="true" aria-describedby="err-${esc(cfg.id)}"` : ''}`;

/* ---------------------------------------------------------------- segmentado */
/* Opção pode trazer `ic`, o nome de um ícone do ICON. Só o segmentado desenha: nos
   chips e no campo com lista a marca competiria com o texto em vez de ajudar. */
function segmentado(cfg){
  const lista = normaliza(cfg.opcoes);
  const sel = selecionados(cfg);
  return `<div class="esc${cfg.erro ? ' com-erro' : ''}">
    ${rotuloHTML(cfg)}
    <div class="seg" role="radiogroup" ${aria(cfg)} data-escolha="${esc(cfg.id)}">
      ${lista.map(o => `<button type="button" role="radio" aria-checked="${sel.includes(o.valor)}"
        onclick="app.escolherLista('${esc(cfg.id)}','${esc(o.valor)}')"
        >${o.ic && ICON[o.ic] ? svgIc(ICON[o.ic]) : ''}${esc(o.nome)}</button>`).join('')}
    </div>
    ${erroHTML(cfg)}
  </div>`;
}

/* ---------------------------------------------------------------- chips */
function chips(cfg){
  const lista = normaliza(cfg.opcoes);
  const sel = selecionados(cfg);
  const papel = cfg.multipla ? 'group' : 'radiogroup';
  return `<div class="esc${cfg.erro ? ' com-erro' : ''}">
    ${rotuloHTML(cfg)}
    <div class="chips" role="${papel}" ${aria(cfg)} data-escolha="${esc(cfg.id)}">
      ${lista.map(o => {
        const on = sel.includes(o.valor);
        const marca = cfg.multipla ? `aria-pressed="${on}"` : `role="radio" aria-checked="${on}"`;
        return `<button type="button" class="chip" ${marca}
          onclick="app.escolherLista('${esc(cfg.id)}','${esc(o.valor)}')">${esc(o.nome)}</button>`;
      }).join('')}
    </div>
    ${erroHTML(cfg)}
  </div>`;
}

/* ---------------------------------------------------------------- campo com lista */
/* A escolhida CONTINUA na lista, marcada com o ✓ — é o padrão de toda lista de
   múltipla escolha do app, e tocar nela de novo desmarca.

   Houve aqui uma opção `escondeEscolhidas`, que tirava a escolhida da lista. Saiu: numa
   lista longa — a de crianças tem a escola inteira — a linha some e a de baixo sobe
   para debaixo do dedo, e o segundo toque acrescenta a CRIANÇA ERRADA. Num registro
   sobre crianças esse erro é pior que desmarcar quem estava, e mais difícil de notar.
   Com a marca, nada se mexe sob o dedo e o estado aparece duas vezes: o ✓ na linha e a
   marca acima do campo. */
function opcoesHTML(cfg, q){
  const sel = selecionados(cfg);
  const lista = filtra(normaliza(cfg.opcoes), q);
  if(!lista.length)
    return `<p class="cl-vazio">${esc(cfg.vazio || 'Nada encontrado.')}</p>`;
  return lista.map(o => {
    const on = sel.includes(o.valor);
    return `<button type="button" class="cl-op" role="option" aria-selected="${on}"
      onclick="app.escolherLista('${esc(cfg.id)}','${esc(o.valor)}')">
      ${o.ini ? `<span class="avatar sm">${esc(o.ini)}</span>` : ''}
      <span class="grow">
        <span class="cl-nome ${esc(o.classe || '')}">${esc(o.nome)}</span>
        ${o.sub ? `<span class="fs11 muted">${esc(o.sub)}</span>` : ''}
      </span>
      <span class="mk" aria-hidden="true"></span>
    </button>`;
  }).join('');
}

/* A lista de escolha múltipla NÃO fecha a cada toque — é o que permite escolher
   várias. O problema é que sem uma saída explícita ela vira uma armadilha no
   celular: ela ocupa 46vh com rolagem própria e overscroll-behavior:contain, então
   quem tenta rolar para alcançar o campo seguinte rola a lista por dentro e a página
   não anda. Com duas crianças escolhidas, medido num Pixel 7, "Papel nesta
   ocorrência" ficava em y=975 numa tela de 915 — fora de alcance.

   Tocar fora fecha, mas os campos de baixo estão dentro de um .esc, e o handler de
   fora ignora o que está dentro de um. Daí o botão Pronto: a saída que faltava. */
function campoLista(cfg){
  const lista = normaliza(cfg.opcoes);
  const aberto = S.listaAberta === cfg.id;
  const comBusca = cfg.busca !== undefined ? cfg.busca : lista.length > 6;
  const sel = selecionados(cfg);
  const marcadas = lista.filter(o => sel.includes(o.valor));
  const ph = esc(cfg.placeholder || 'Escolher');

  const resumo = cfg.multipla
    ? (marcadas.length
        ? marcadas.map(o => `<span class="tok">
            ${o.ini ? `<span class="avatar sm">${esc(o.ini)}</span>` : ''}${esc(o.nome)}
            <span class="x" role="button" aria-label="Tirar ${esc(o.nome)}"
              onclick="event.stopPropagation();app.escolherLista('${esc(cfg.id)}','${esc(o.valor)}')"
              >&times;</span></span>`).join('')
        : `<span class="cl-ph">${ph}</span>`)
    : (marcadas.length
        ? `<span class="cl-val ${esc(marcadas[0].classe || '')}">${esc(marcadas[0].nome)}</span>`
        : `<span class="cl-ph">${ph}</span>`);

  /* `data-escolha` também aqui: o segmentado e os chips sempre tiveram, e sem ele no
     campo com lista não havia como achar um campo pela estrutura — só pelo texto. Com
     todo campo de formulário virando lista, isso deixaria os testes cegos. */
  return `<div class="esc cl${aberto ? ' aberto' : ''}${cfg.erro ? ' com-erro' : ''}"
       data-escolha="${esc(cfg.id)}">
    ${rotuloHTML(cfg)}
    <button type="button" class="cl-campo" id="cp-${esc(cfg.id)}"
      role="combobox" aria-haspopup="listbox" aria-expanded="${aberto}"
      aria-controls="ops-${esc(cfg.id)}" ${aria(cfg)}
      onclick="app.abrirLista('${esc(cfg.id)}')">
      <span class="grow cl-resumo">${resumo}</span>
      <span class="cl-seta" aria-hidden="true">&#9662;</span>
    </button>
    ${aberto ? `<div class="cl-lista">
      ${comBusca ? `<div class="cl-busca">
        <span class="ic" aria-hidden="true">${svgIc(ICON.busca)}</span>
        <input id="bl-${esc(cfg.id)}" placeholder="Buscar" autocomplete="off"
               oninput="app.filtrarLista('${esc(cfg.id)}', this.value)">
      </div>` : ''}
      <div class="cl-ops" id="ops-${esc(cfg.id)}" role="listbox"
           ${cfg.multipla ? 'aria-multiselectable="true"' : ''}>${opcoesHTML(cfg, '')}</div>
      ${cfg.rodape || ''}
      ${cfg.multipla ? `<button type="button" class="cl-pronto"
        onclick="app.fecharLista()">Pronto${marcadas.length ? ` · ${marcadas.length}` : ''}</button>` : ''}
    </div>` : ''}
    ${erroHTML(cfg)}
  </div>`;
}

/* ---------------------------------------------------------------- porta de entrada */
/** cfg: { id, rotulo, opcoes, valor, multipla, busca, placeholder, vazio, erro,
           rodape, aoEscolher, forcar }

    Opção: { valor, nome, sub, ini, classe }. `classe` existe para a gravidade: ali a
    COR é a informação — quatro tons de um matiz, do claro ao escuro — e virar texto
    numa lista desfaria isso. A classe vai escapada e só nomeia estilo que já existe
    na folha; nada de HTML cru vindo de fora. */
export function escolha(cfg){
  CAMPOS[cfg.id] = cfg;
  if(cfg.forcar === 'segmentado') return segmentado(cfg);
  if(cfg.forcar === 'chips') return chips(cfg);
  return campoLista(cfg);
}

/* ---------------------------------------------------------------- handlers */
/* ---------------------------------------------------------------- caber na tela

   O painel não pode passar da área visível, em aparelho nenhum. A conta é sempre a
   mesma, e é proporção do espaço que sobra ABAIXO DO CAMPO — não da tela inteira:

     disponível = base da área útil − topo do painel − folga

   A base da área útil é o topo da barra de abas, quando ela existe, e a base da área
   visível quando não. A área visível vem do `visualViewport`, que é o único que enxerga
   o teclado: no iOS o `innerHeight` não muda quando ele sobe, e é justamente com o
   teclado aberto que a lista é usada, porque a busca recebe foco ao abrir.

   O teto de 70dvh fica no CSS. Aqui só se mede o disponível.

   Abaixo de PISO_OPCOES não vale mais espremer: a lista viraria uma fresta. Nesse caso
   o painel fica no tamanho mínimo e é a página que rola até ele. */
const FOLGA = 8;
const PISO_OPCOES = 104;            // duas linhas de opção

function espacoUtil(){
  const vv = window.visualViewport;
  const base = vv ? vv.height + vv.offsetTop : window.innerHeight;
  const abas = document.querySelector('.tabbar');
  if(!abas) return base;
  const topo = abas.getBoundingClientRect().top;
  /* Com a barra de abas fora da área visível (teclado aberto no Android, que a empurra
     para baixo), quem manda é a área visível. */
  return Math.min(base, topo);
}

/* Rolar o que sobrar, pela conta — e não por `scrollIntoView`.

   A barra de abas é fixa por cima do conteúdo: para o navegador, a área atrás dela está
   visível, então `scrollIntoView` acha que o painel já está à vista e não rola nada. Em
   tela curta, onde o painel bate no piso de duas linhas e ainda passa alguns pixels da
   barra, era exatamente isso que deixava o Pronto escondido. */
function trazerParaVista(painel){
  const sobra = painel.getBoundingClientRect().bottom - espacoUtil() + FOLGA;
  if(sobra <= 0) return;
  const caixa = document.getElementById('scroll');
  (caixa || window).scrollBy({ top: sobra, behavior: 'smooth' });
}

function ajustarAltura(id){
  const campo = document.querySelector(`[data-escolha="${id}"]`);
  const painel = campo && campo.querySelector('.cl-lista');
  if(!painel) return;
  const fixos = ['.cl-busca', '.cl-rodape', '.cl-pronto']
    .reduce((t, sel) => {
      const e = painel.querySelector(sel);
      return t + (e ? e.getBoundingClientRect().height : 0);
    }, 0);
  const disponivel = espacoUtil() - painel.getBoundingClientRect().top - FOLGA;
  const minimo = fixos + PISO_OPCOES;
  painel.style.setProperty('--cl-alt', Math.max(disponivel, minimo) + 'px');
  /* Quando o piso ganhou do disponível, o painel passa da barra de abas pelo tanto que
     faltou. A página rola essa diferença, e aí ele cabe. */
  if(disponivel < minimo) trazerParaVista(painel);
}

/* Todo desenho refaz a medida, porque todo desenho recria o painel e apaga o
   `--cl-alt` dele. E a medida muda de verdade a cada escolha: as marcas acima do campo
   crescem, quebram linha e empurram o painel para baixo, encolhendo o que sobra. */
posRender.push(() => { if(S.listaAberta) ajustarAltura(S.listaAberta); });

/* Enquanto a lista está aberta, o painel acompanha o teclado e o giro da tela. */
let seguindo = null;
function seguirTela(id){
  pararDeSeguir();
  seguindo = () => ajustarAltura(id);
  window.visualViewport
    ? window.visualViewport.addEventListener('resize', seguindo)
    : window.addEventListener('resize', seguindo);
}
function pararDeSeguir(){
  if(!seguindo) return;
  window.visualViewport
    ? window.visualViewport.removeEventListener('resize', seguindo)
    : window.removeEventListener('resize', seguindo);
  seguindo = null;
}

app.abrirLista = id => {
  S.listaAberta = S.listaAberta === id ? null : id;
  render();
  if(S.listaAberta !== id) return pararDeSeguir();
  const b = document.getElementById('bl-' + id);
  if(b) b.focus();
  ajustarAltura(id);
  seguirTela(id);
  /* O PAINEL, e não as opções: mirar `#ops-<id>` encostava a base das OPÇÕES no limite
     e deixava o rodapé e o botão Pronto logo abaixo dele, sempre fora da tela. */
  const campo = document.querySelector(`[data-escolha="${id}"]`);
  const painel = campo && campo.querySelector('.cl-lista');
  if(painel) trazerParaVista(painel);
};

app.filtrarLista = (id, q) => {
  const cfg = CAMPOS[id];
  const alvo = document.getElementById('ops-' + id);
  if(cfg && alvo) alvo.innerHTML = opcoesHTML(cfg, q);
};

/** Único handler dos três controles. */
app.escolherLista = (id, valor) => {
  const cfg = CAMPOS[id];
  if(!cfg) return;
  if(!cfg.multipla) S.listaAberta = null;
  if(typeof cfg.aoEscolher === 'function') cfg.aoEscolher(valor);
  render();
};

/** Fecha a lista aberta, se houver. Usado pelo voltar e pelo Esc. */
export function fecharLista(){
  if(!S.listaAberta) return false;
  const id = S.listaAberta;
  S.listaAberta = null;
  pararDeSeguir();
  render();
  const campo = document.getElementById('cp-' + id);
  if(campo) campo.focus();
  return true;
}
app.fecharLista = fecharLista;

if(typeof document !== 'undefined'){
  /* Tocar fora fecha. */
  document.addEventListener('click', ev => {
    if(!S.listaAberta) return;
    if(ev.target.closest && ev.target.closest('.esc')) return;
    S.listaAberta = null;
    render();
  });

  /* Teclado: Esc fecha, setas andam, Enter escolhe. Vale para a lista e para os
     grupos de rádio, que é o que se espera de um controle de seleção. */
  document.addEventListener('keydown', ev => {
    if(ev.key === 'Escape' && S.listaAberta){ ev.preventDefault(); fecharLista(); return; }

    const dentro = ev.target.closest && ev.target.closest('.cl-lista, [data-escolha]');
    if(!dentro) return;
    const itens = Array.from(dentro.querySelectorAll('.cl-op, button[role="radio"], .chip'));
    if(!itens.length) return;
    const i = itens.indexOf(document.activeElement);

    if(ev.key === 'ArrowDown' || ev.key === 'ArrowRight'){
      ev.preventDefault(); itens[Math.min(i + 1, itens.length - 1) < 0 ? 0 : Math.min(i + 1, itens.length - 1)].focus();
    } else if(ev.key === 'ArrowUp' || ev.key === 'ArrowLeft'){
      ev.preventDefault(); itens[Math.max(i - 1, 0)].focus();
    } else if(ev.key === 'Home'){ ev.preventDefault(); itens[0].focus(); }
    else if(ev.key === 'End'){ ev.preventDefault(); itens[itens.length - 1].focus(); }
  });
}
