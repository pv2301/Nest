/* As regras de negócio, num lugar só.

   Por que .mjs e não .js: este módulo é carregado pelos dois lados. O navegador o
   importa direto; a API, que é CommonJS, o carrega por `await import()`. Assim a
   regra existe uma vez, e não duas que discordam — que era o caso: o servidor
   mandava à Miss todo registro cuja cadeia citasse a turma dela, em qualquer estado,
   enquanto a tela só mostrava depois que a ciência chegava até ela. O navegador
   recebia registro que a interface escondia.

   Nada aqui toca em tela, banco ou rede: entra dado, sai decisão. É o que permite
   testar os dois lados com as mesmas ocorrências e exigir o mesmo resultado.

   Sem import nenhum, de propósito: config.js é servido como módulo ao navegador mas
   o Node o lê como CommonJS, e um import aqui quebraria o lado servidor. O que era
   regra dentro da configuração veio para cá. */

/* Nível 1 sem gatilho se encerra na ciência da Miss, sem subir para a gestão.
   Estava em config.js como se fosse ajuste; é regra, e precisa valer nos dois lados. */
export const NIVEL1_ENCERRA_NA_MISS = true;

/* Quantos dias a foto fica guardada antes de o sistema apagá-la sozinho.

   Mora aqui, e não em config.js, pelo mesmo motivo da regra acima: config.js é
   módulo ES e a API é CommonJS, que não o importa — então o servidor nunca leria o
   número de lá e ficaria com uma cópia própria, livre para divergir. É regra de
   tratamento de dado de criança, não identidade da escola. */
export const RETENCAO_FOTO_DIAS = 180;

/* ---------------------------------------------------------------- quem vê */

/** O registro aguarda a ciência desta pessoa agora? */
export function aguardaCiencia(conta, o){
  const n = (o.chain || []).find(c => c && c.st === 'now');
  if(!n) return false;
  if(conta.papel === 'gestao') return String(n.nivel).startsWith('Gestão');
  if(conta.papel === 'miss')   return !!conta.turma && String(n.nivel).includes(conta.turma);
  return false;
}

/** Esta pessoa pode ver este registro?

    A gestão vê tudo. A Miss vê o que escreveu, o que aguarda a ciência dela, e o que
    a turma dela já reconheceu. Não vê o que está na fila atrás de outra turma — vai
    ver quando chegar a vez dela.

    `volta` conta junto com `ok`: quem devolve para correção sai da própria fila (é o
    que tira o registro de "aguardando a sua ciência"), e sem esta linha sairia também
    de vista — a Miss devolveria um registro e não conseguiria mais abri-lo para ver o
    que respondeu. */
export function quemVe(conta, o){
  if(!conta || !o) return false;
  if(conta.papel === 'gestao') return true;
  if(o.autorLogin === conta.login) return true;
  if(aguardaCiencia(conta, o)) return true;
  return conta.papel === 'miss' && !!conta.turma &&
    (o.chain || []).some(c => c && String(c.nivel).includes(conta.turma) &&
                              (c.st === 'ok' || c.st === 'volta'));
}

/** Há uma devolução esperando resposta neste registro? */
export function devolucaoAberta(o){
  return !!(o && o.devolucao && o.devolucao.motivo);
}

/** Quem corrige: a autora enquanto ninguém deu ciência, e a gestão sempre.

    Mais a autora de um registro DEVOLVIDO, mesmo que já haja ciência dada. Sem esta
    linha a devolução da gestão não servia para nada: um registro só chega à gestão
    depois da ciência da Miss, então a trava acima já estava fechada, e quem registrou
    recebia de volta um registro que não podia tocar. A tela dizia "edição reaberta" e
    mostrava "Registro travado pela ciência".

    A devolução é o que reabre, e fechar de novo é do servidor, ao receber a correção:
    assim a janela dura exatamente o que precisa durar. */
export function podeCorrigir(conta, o){
  if(!conta || !o) return false;
  if(conta.papel === 'gestao') return true;
  if(o.autorLogin !== conta.login) return false;
  if(devolucaoAberta(o)) return true;
  return !(o.chain || []).some(c => c.st === 'ok');
}

/* ------------------------------------------------------------- devolução */

/* Devolver um registro a quem o escreveu é decisão sobre um documento, então mora
   aqui, inteira, e não em metade da tela mais metade do servidor. A tela desenha o
   que estas funções decidem; o servidor grava o que elas devolvem. Era exatamente o
   que faltava: a tela marcava `status` e mais nada, e o servidor nem sabia que uma
   devolução tinha acontecido.

   Nenhuma delas muda o registro que recebe: devolvem um novo, como o resto deste
   arquivo devolve decisões. */

/** Tamanho mínimo do motivo. O mesmo da remoção: quem devolve tem de dizer o que
    precisa ser ajustado, senão quem corrige fica adivinhando. */
export const MOTIVO_MIN = 5;

/** Quem pode devolver: quem está com o registro na mão agora. Não basta ser da
    gestão — devolver um registro que já saiu da sua vez seria mexer na fila de
    outra pessoa. */
export function podeDevolver(conta, o){
  return aguardaCiencia(conta, o) && !devolucaoAberta(o);
}

/** O registro depois de devolvido.

    O elo que aguardava vai para `volta`, e não para `ok`: `ok` é ciência dada, e
    gravar ciência que ninguém deu seria falsificar o documento. Como `aguardaCiencia`
    só procura `now`, o `volta` já tira o registro da fila de quem devolveu, que era
    o terceiro defeito — o registro continuava em "Aguardando sua ciência" de quem
    acabara de devolvê-lo. */
export function comDevolucao(o, { motivo, porLogin, porNome, em }){
  const i = (o.chain || []).findIndex(c => c && c.st === 'now');
  const chain = (o.chain || []).map((c, k) => k === i ? { ...c, st:'volta' } : c);
  return { ...o, chain, status:'devolvido',
    devolucao: { motivo:String(motivo).trim(), porLogin, porNome,
                 em: em || new Date().toISOString() } };
}

/** O registro depois que a correção chega: a devolução se encerra e o elo volta a
    aguardar, para quem pediu o ajuste poder ver o que mudou. */
export function semDevolucao(o){
  if(!devolucaoAberta(o)) return o;
  const i = (o.chain || []).findIndex(c => c && c.st === 'volta');
  const chain = (o.chain || []).map((c, k) => k === i ? { ...c, st:'now' } : c);
  const fora = { ...o, chain, status:'aguarda_miss' };
  delete fora.devolucao;
  return fora;
}

/* ---------------------------------------------------------------- cadeia */

/** Para quem o registro sobe, e por quê.

    Ciência paralela: uma Miss por turma envolvida, menos a própria autora; depois a
    gestão, quando houver gatilho. Devolve só a decisão — quem desenha é a tela, quem
    grava é o servidor, e ambos partem daqui. */
export function montarDestinos({ papelAutor, turmaAutor, turmas = [], missDaTurma = () => null,
                                 temAnterior = false, sev = 0, temFoto = false }){
  if(papelAutor === 'gestao')
    return [{ nivel:'Encerrado por você', nota:'A gestão registra e conclui no mesmo ato', encerra:true }];

  const out = [];
  for(const t of turmas){
    if(papelAutor === 'miss' && turmaAutor === t) continue;
    const m = missDaTurma(t);
    out.push(m
      ? { nivel:`${m.nome} (Turma ${t})`, nota:'Confirma a gravidade e acrescenta o contexto' }
      : { nivel:`Gestão (Turma ${t} sem Miss ativa)`, nota:'Nenhuma Miss cadastrada para esta turma' });
  }

  const gatilho = sev > 1 || temFoto || temAnterior;
  if(gatilho || !NIVEL1_ENCERRA_NA_MISS)
    out.push({ nivel:'Gestão', nota: sev > 1 ? 'Gravidade ' + sev : 'Gatilho: foto anexada ou registro recente' });
  else
    out.push({ nivel:'Encerra na Miss', nota:'Nível 1 sem gatilho · entra no resumo diário da gestão', encerra:true });

  return out;
}

/** Os destinos no formato que fica gravado no registro. */
export function paraCadeia(destinos){
  const c = (destinos || [])
    .filter(x => !x.encerra)
    .map((x, i) => ({ nivel:x.nivel, st: i === 0 ? 'now' : 'wait' }));
  return c.length ? c : [{ nivel:'Gestão', st:'now' }];
}

/* ---------------------------------------------------------------- o que falta */

/** O que impede o envio, e em qual passo. Cada item diz o campo, para o campo poder
    se marcar em vez de a pessoa caçar na tela qual era.

    `ctx` é opcional e leva `{ pendentes, novo }`. `pendentes` é quantas citações de
    nome ambíguas a narrativa ainda deixa sem resposta: quem acha as citações é
    citacoes.mjs, e quem sabe o cadastro é quem chama — a tela e o servidor. Sem
    `ctx`, a regra é pulada: é o que deixa um chamador que não conhece o cadastro usar
    o resto. `novo` diz se o registro está nascendo, e vale para a regra do local.

    Travar o envio por isso é deliberado. Um registro gravado com citação ambígua
    pendente é um registro cujo relatório não sabe o que anonimizar, e é tarde para
    perguntar quando o papel vai à família. A saída de um toque é "não é uma
    criança", no próprio bloco, então não há beco sem saída. */
export function oQueFalta(d, ctx){
  const f = [];
  if(!d) return f;
  const OUTRO = 'Outro';
  if(!d.categoria) f.push({ passo:1, campo:'categoria', texto:'Escolher a categoria' });
  else if(!d.tipo) f.push({ passo:1, campo:'tipo', texto:'Escolher o tipo' });
  if(d.tipo === OUTRO && !String(d.tipoOutro || '').trim())
    f.push({ passo:1, campo:'tipoOutro', texto:'Descrever o tipo em "Outro"' });
  if(!d.sev) f.push({ passo:1, campo:'gravidade', texto:'Escolher a gravidade' });
  if(!(d.envolvidos || []).length)
    f.push({ passo:2, campo:'criancas', texto:'Selecionar ao menos uma criança' });
  else if(d.envolvidos.some(e => !e.papel))
    f.push({ passo:2, campo:'papel', texto:'Marcar o papel de cada criança' });
  /* Onde aconteceu era opcional em todo lugar — nem esta regra o mencionava —, e o
     modo rápido nunca perguntava. O resultado medido: vinte registros espalhados por
     cinco locais caem todos na linha "Não informado" da tabela que a gestão usa para
     decidir onde precisa de mais gente. Campo opcional é campo pulado.

     Cobrado só ao CRIAR. Um registro antigo sem local tem de continuar podendo ser
     corrigido, e ao abrir a correção o campo está lá para ser preenchido: assim o dado
     antigo se recupera aos poucos, em vez de a regra travar justamente a tela que o
     consertaria. */
  if(ctx && ctx.novo && !String(d.local || '').trim())
    f.push({ passo:3, campo:'local', texto:'Escolher onde aconteceu' });
  if(d.local === OUTRO && !String(d.localOutro || '').trim())
    f.push({ passo:3, campo:'localOutro', texto:'Escrever qual é o outro local' });
  if(String(d.desc || '').trim().length <= 8)
    f.push({ passo:3, campo:'descricao', texto:'Escrever a descrição do ocorrido' });
  if(!d.presenciou && !String(d.informanteNome || '').trim())
    f.push({ passo:3, campo:'informante', texto:'Informar quem relatou' });
  const pendentes = ctx && Number(ctx.pendentes) || 0;
  if(pendentes)
    f.push({ passo:3, campo:'citacoes', texto: pendentes === 1
      ? 'Confirmar de qual criança é o nome citado'
      : `Confirmar de quais crianças são os ${pendentes} nomes citados` });
  return f;
}
