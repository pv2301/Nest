/* Puxar para atualizar.

   O app já sabe recarregar — recarregar() em core.js busca tudo de novo —, mas só
   havia como pedir isso entrando e saindo de uma tela. Num celular o gesto esperado
   é arrastar a lista para baixo, e é o que falta.

   Vale em qualquer tela, porque o que se recarrega é o estado inteiro e não o que
   está em vista. Só não se arma antes do login: ali não há sessão, e recarregar()
   voltaria sem fazer nada — um gesto que não responde ensina que o gesto não existe.

   O conteúdo desce com o dedo e o indicador aparece atrás dele. A resistência (45%
   do arrasto) é o que faz o gesto parecer preso ao dedo em vez de solto; sem ela, um
   deslize distraído já dispara a atualização.

   A FOLGA É O QUE NÃO PODE SUMIR DAQUI. A primeira versão chamava preventDefault()
   assim que o dedo andava 1px, e isso cancela o clique que o navegador sintetiza ao
   fim do toque: medido num Pixel 7, 2px de deriva já matavam qualquer seleção, o
   botão "Sem identificar" e a linha "Continuar registro". Nenhum dedo real encosta
   na tela sem andar dois pixels. Enquanto o arrasto não passa de FOLGA, aqui não se
   barra nada e não se move nada — o toque segue sendo um toque.

   O navegador não tem o gesto nativo aqui: .scroll usa overscroll-behavior:contain,
   então este é o único que existe e não há dois a disputar. */

import { S, recarregar } from './core.js';
import { selo } from './util.js';

const FOLGA  = 10;    /* antes disto é toque, não arrasto — como Android e iOS */
const LIMITE = 56;    /* a partir daqui, soltar atualiza */
const TETO   = 96;    /* o conteúdo não desce mais que isto */
const ATRITO = 0.45;  /* quanto do arrasto vira deslocamento */

let caixa, conteudo, marca;
let inicioY = null, dist = 0, puxando = false, ocupado = false;

const mover = px => {
  conteudo.style.transform = px ? `translateY(${px}px)` : '';
  conteudo.style.transition = px ? 'none' : 'transform .22s ease-out';
  marca.style.opacity = px ? Math.min(1, px / LIMITE) : 0;
  marca.classList.toggle('pronto', px >= LIMITE);
};

function comecar(e){
  if(ocupado || !S.conta || e.touches.length !== 1) return;
  /* Com a tabela em tela cheia aberta, não. Ela cobre a janela inteira, e o dedo que
     arrasta ali está arrastando a tabela — não a tela que ficou embaixo.

     Na prática o toque nem chega aqui, porque o painel é irmão de `.app` e o evento
     não sobe até o rolador. Mas isso é acidente de empilhamento, não decisão: basta um
     layout mudar para o app voltar a atualizar por trás de um painel aberto. A regra
     fica escrita. */
  if(S.heatCheio) return;
  /* Só do topo: no meio da lista o arrasto para baixo é rolagem, não atualização. */
  if(caixa.scrollTop > 0) return;
  inicioY = e.touches[0].clientY;
  dist = 0;
}

function arrastar(e){
  if(inicioY === null) return;
  const cru = e.touches[0].clientY - inicioY;
  /* Subindo, ou já rolou: o gesto é rolagem. Devolve o controle ao navegador. */
  if(cru <= 0 || caixa.scrollTop > 0){ cancelar(); return; }
  /* Dentro da folga ainda pode ser um toque. Sair daqui sem barrar nada é o que
     mantém os botões funcionando no celular. */
  if(!puxando && cru < FOLGA) return;
  puxando = true;
  /* Desconta a folga: senão o conteúdo saltaria 4px no instante em que o gesto
     assume. */
  dist = Math.min((cru - FOLGA) * ATRITO, TETO);
  /* Só agora: um preventDefault antes de saber a direção mataria a rolagem normal e
     o toque. */
  if(e.cancelable) e.preventDefault();
  mover(dist);
}

async function soltar(){
  if(inicioY === null) return;
  const disparar = puxando && dist >= LIMITE;
  inicioY = null; puxando = false;
  if(!disparar) return mover(0);

  ocupado = true;
  mover(LIMITE);
  marca.classList.add('girando-ativo');
  girarSelo(true);
  try { await recarregar({ silencioso:true }); }
  finally {
    marca.classList.remove('girando-ativo');
    girarSelo(false);
    ocupado = false;
    mover(0);
    /* render() do recarregar troca o HTML de #view; a transformação mora em #view,
       então é reposta aqui, depois. */
  }
}

function cancelar(){
  if(inicioY === null) return;
  inicioY = null; puxando = false;
  mover(0);
}

/* O indicador é o selo da escola, e quem o desenha é este arquivo — não o
   index.html — para o desenho da marca viver num lugar só, em util.js.

   O giro é ligado na classe do próprio `<svg>`, e não num ancestral: assim a mesma
   regra de CSS serve o selo onde quer que ele apareça girando, sem um seletor por
   contexto. */
const girarSelo = ligado => {
  const s = marca && marca.querySelector('.seal');
  if(s) s.classList.toggle('girando', ligado);
};

/** Liga o gesto. Chamado uma vez, na partida do app. */
export function ligarPuxar(){
  caixa = document.getElementById('scroll');
  conteudo = document.getElementById('view');
  marca = document.getElementById('puxar');
  if(!caixa || !conteudo || !marca) return;
  marca.innerHTML = selo();
  caixa.addEventListener('touchstart', comecar, { passive:true });
  caixa.addEventListener('touchmove', arrastar, { passive:false });
  caixa.addEventListener('touchend', soltar);
  caixa.addEventListener('touchcancel', cancelar);
}
