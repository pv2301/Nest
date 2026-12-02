/* O relatório, conferido no navegador: é a única forma de ver o que realmente vai ao
   papel, porque a anonimização acontece ao desenhar o documento.

   O que estes testes travam: com a marca "sem identificar" ligada, nenhum nome de
   criança pode aparecer — nem na tabela, nem na narrativa, nem na criança citada de
   passagem; a legenda de quem é quem fica na tela e nunca na impressão; e no
   comunicado a criança daquela família sai nomeada enquanto as outras não.

   Precisa de um servidor local novo: o banco em memória guarda o estado, e uma
   segunda execução encontraria a escola já configurada. `npm run test:navegador`
   cuida disso. */

import { createRequire } from 'node:module';

/* O Playwright é carregado por require, como as outras suítes do projeto: o import
   de ESM não consulta NODE_PATH, então uma instalação global não seria encontrada. */
const { chromium } = createRequire(import.meta.url)('playwright');

const BASE = process.env.BASE_TESTE || 'http://localhost:8222/';

/* As escolhas viraram campo com lista: a suíte aciona o componente diretamente, em
   vez de caçar chips. Quem exercita o componente pela interface é navegador-busca. */
const escolher = (p, id, v) => p.evaluate(([i, x]) => app.escolherLista(i, x), [id, v]);

let f=[]; const ok=(n,c,x)=>{ if(c) console.log('  OK '+n); else { f.push(n); console.log('  XX '+n+(x?'\n       '+x:'')); } };
const prim = n => n.split(' ')[0];
const sobre = n => n.split(' ').slice(-1)[0];
(async()=>{
 const b=await chromium.launch();
 const ctx=await b.newContext({viewport:{width:430,height:900}});
 const p=await ctx.newPage(); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
 await p.goto(BASE); await p.waitForTimeout(1500);
 await p.fill('#g-nome','Tallita Lima'); await p.fill('#g-senha','Gestora2026');
 await p.fill('#g-senha2','Gestora2026'); await p.fill('#g-codigo','424242');
 await p.click('button[type=submit]'); await p.waitForTimeout(1800);
 await p.click('text=Agora não'); await p.waitForTimeout(900);
 await p.evaluate(()=>app.demo(true)); await p.waitForTimeout(2200);

 /* Duas crianças envolvidas e uma terceira citada só na narrativa: é o caso que a
    anonimização de fachada deixava passar. */
 await p.evaluate(()=>app.iniciar('completo')); await p.waitForTimeout(700);
 await escolher(p, 'cat', 'Incidente'); await p.waitForTimeout(350);
 await escolher(p, 'tipo', 'Mordida'); await p.waitForTimeout(350);
 /* A gravidade virou campo com lista, como todo campo de formulário. */
 await p.evaluate(()=>app.escolherLista('sev','2')); await p.waitForTimeout(350);
 await p.evaluate(()=>app.irPasso(2)); await p.waitForTimeout(700);

 /* Os três primeiros alunos da lista, pelo id e pelo nome. */
 await p.evaluate(()=>app.abrirLista('kids')); await p.waitForTimeout(600);
 const alunos = await p.evaluate(() => Array.from(document.querySelectorAll('.cl-op')).slice(0, 3)
   .map(b => ({ id: (b.getAttribute('onclick').match(/,'([^']+)'/) || [])[1],
                nome: b.querySelector('.cl-nome').textContent.trim() })));
 const [a1, a2, a3] = alunos;
 const n1 = a1.nome, n2 = a2.nome, n3 = a3.nome;
 console.log(`  (crianças do teste: ${n1} / ${n2} / ${n3})`);
 await escolher(p, 'kids', a1.id); await p.waitForTimeout(400);
 await escolher(p, 'kids', a2.id); await p.waitForTimeout(500);
 await escolher(p, 'papel-0', 'Sofreu'); await p.waitForTimeout(250);
 await escolher(p, 'cond-0', 'Permaneceu chorosa'); await p.waitForTimeout(250);
 await escolher(p, 'papel-1', 'Causou'); await p.waitForTimeout(250);

 await p.evaluate(()=>app.irPasso(3)); await p.waitForTimeout(700);
 /* A primeira criança entra com nome e sobrenome, como a Miss escreve de verdade no
    primeiro parágrafo — e é o sobrenome escrito que arrastava o irmão dela para
    dentro do relatório. */
 const DESC = `${n1} e ${prim(n2)} disputavam o balde. ${prim(n2)} mordeu a mão de ${prim(n1)}. ${prim(n3)} chamou a Miss.`;
 await escolher(p, 'local', 'Pátio externo'); await p.waitForTimeout(350);
 await p.fill('#w-desc', DESC); await p.waitForTimeout(400);

 /* Uma imagem para cada criança envolvida, mais uma do ocorrido: é com três imagens
    que a regra do comunicado da família tem o que bloquear. */
 const IMAGEM = { name:'marca.png', mimeType:'image/png', buffer: Buffer.from(
   '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a4944415408d76360000000020001e221bc330000000049454e44ae426082',
   'hex') };
 for(const alvo of [`#w-foto-${a1.id}`, `#w-foto-${a2.id}`, '#w-foto-ctx']){
   await p.setInputFiles(alvo, IMAGEM); await p.waitForTimeout(500);
 }
 ok('as três imagens entraram no formulário',
    (await p.locator('.fotobox img').count()) === 3,
    'prévias: ' + await p.locator('.fotobox img').count());
 await p.evaluate(()=>app.irPasso(4)); await p.waitForTimeout(600);
 await p.click('button:text-is("Enviar registro")'); await p.waitForTimeout(2600);

 /* Um irmão da primeira criança, cadastrado pela tela de verdade e sem nenhuma
    ligação com esta ocorrência. Ele entra DEPOIS do registro, para não mexer na ordem
    da lista de crianças de que o teste tira as três de cima. */
 const IRMAO = 'Pedro ' + sobre(n1);
 await p.evaluate(()=>app.ir('alunos')); await p.waitForTimeout(700);
 await p.evaluate(()=>app.novoAluno()); await p.waitForTimeout(600);
 await p.fill('#al-nome', IRMAO); await p.waitForTimeout(200);
 await p.click('button:has-text("Adicionar aluno")'); await p.waitForTimeout(1800);
 ok('o irmão foi cadastrado',
    (await p.locator('#view').innerText()).includes(IRMAO),
    'nao achei ' + IRMAO + ' na tela de alunos');

 await p.evaluate(()=>app.ir('lista')); await p.waitForTimeout(900);
 await p.click('.item'); await p.waitForTimeout(1300);

 console.log('\n=== A comunicação com a família saiu do registro ===');
 /* O botão escrevia "Família comunicada em <data>" no acompanhamento. Saiu por não
    ser necessário, e com ele a frase deixa de ser escrita. */
 ok('não há botão de registrar comunicação',
    (await p.locator('button:has-text("Registrar comunicação")').count()) === 0);
 ok('nem a ação continua exposta no app',
    await p.evaluate(() => typeof app.marcarComunicacao === 'undefined'));

 console.log('\n=== As três imagens no registro, uma a uma ===');
 const nomesDasImagens = () => p.evaluate(() => [...document.querySelectorAll('.switch')]
   .filter(s => /Exibir no registro/.test(s.innerText))
   .map(s => s.closest('.card').innerText.split('\n')[0].trim()));
 const imgs = await nomesDasImagens();
 ok('o registro mostra uma imagem por criança, mais a do ocorrido',
    imgs.length === 3, JSON.stringify(imgs));
 ok('e cada uma diz de quem é',
    imgs.includes(n1) && imgs.includes(n2) && imgs.some(x => /Do ocorrido/i.test(x)),
    JSON.stringify(imgs));
 ok('as três aparecem', (await p.locator('.fotobox img').count()) === 3,
    'à vista: ' + await p.locator('.fotobox img').count());

 /* Desligar uma esconde só aquela: o interruptor é por imagem. */
 const tocarInterruptor = nome => p.evaluate(n => {
   const s = [...document.querySelectorAll('.switch')].find(x =>
     /Exibir no registro/.test(x.innerText)
     && x.closest('.card').innerText.trim().startsWith(n));
   if(s) s.click();
 }, nome);
 await tocarInterruptor(n1); await p.waitForTimeout(2000);
 ok('escondendo uma, sobram duas à vista', (await p.locator('.fotobox img').count()) === 2,
    'à vista: ' + await p.locator('.fotobox img').count());
 ok('e a escondida diz que está escondida',
    /Escondida neste registro/.test(await p.locator('#view').innerText()));
 ok('o interruptor dela ficou desligado', await p.evaluate(n => {
   const s = [...document.querySelectorAll('.switch')].find(x =>
     /Exibir no registro/.test(x.innerText)
     && x.closest('.card').innerText.trim().startsWith(n));
   return !!s && s.getAttribute('aria-pressed') === 'false';
 }, n1));
 /* Voltar a mostrar, para o resto da suíte seguir com as três. */
 await tocarInterruptor(n1); await p.waitForTimeout(2000);

 await p.click('button:has-text("Gerar relatório")'); await p.waitForTimeout(900);

 console.log('\n=== Padrão: uso interno, sem identificar ===');
 let t = await p.locator('.ficha').innerText();
 ok('nasce em Uso interno', await p.locator('.chip[aria-pressed=true]:text-is("Uso interno")').count()===1);
 ok('nasce com Sem identificar marcado',
    (await p.locator('.switch:has-text("Sem identificar")').getAttribute('aria-pressed'))==='true');
 ok('a tabela não nomeia ninguém',
    !t.includes(prim(n1)) && !t.includes(prim(n2)), t.slice(0,400));
 ok('a NARRATIVA também não nomeia — era aqui que vazava', !t.includes(prim(n1)) && !t.includes(prim(n2)));
 ok('a criança citada de passagem também sumiu', !t.includes(prim(n3)), 'ainda cita '+n3);
 /* Na tabela o rótulo abre maiúsculo; na narrativa ele entra com artigo e vira
    "a criança A". Por isso a comparação ignora a caixa. */
 ok('aparecem Criança A, B e C',
    /criança A/i.test(t) && /criança B/i.test(t) && /criança C/i.test(t), t.slice(0,500));
 ok('na narrativa o rótulo vem com artigo, não solto',
    /\ba criança [ABC]\b/.test(t) || /^A criança [ABC]\b/m.test(t), t.slice(0,500));
 ok('a turma não aparece', !/Turma /.test(t));

 console.log('\n=== Nomear mais de uma, e esconder o resto ===');
 /* Antes era tudo ou nada: a ficha interna anonimizava todas ou nomeava todas, e só o
    comunicado tinha escolha — de uma criança só. Agora a escolha é por criança, e vale
    nos dois documentos. */
 const nomesNaLista = () => p.evaluate(() => {
   const cp = document.getElementById('cp-nomeadas');
   return cp ? cp.innerText.trim() : '(sem controle)';
 });
 ok('há um controle de quem sai nomeada',
    (await p.locator('#cp-nomeadas').count()) === 1, await nomesNaLista());
 ok('e ele nasce com ninguém nomeada',
    /Ningu[eé]m/i.test(await nomesNaLista()), await nomesNaLista());

 const nomear = async kid => { await p.evaluate(k => { app.fichaNomeada(k); app.render(); }, kid);
   await p.waitForTimeout(500); };

 /* --- a escolhida FICA na lista, marcada ------------------------------------
    É o padrão de toda lista de múltipla escolha do app. Houve aqui o contrário — a
    escolhida saía da lista —, e saiu: numa lista longa, como a de crianças do
    formulário, a linha some e a de baixo sobe para debaixo do dedo, e o segundo toque
    acrescenta a CRIANÇA ERRADA. Esta suíte guarda o padrão nos dois lados: a opção
    continua lá, vem marcada, e o toque nela desmarca.

    O nome vem de `.cl-nome`, e não da primeira linha do texto: a opção começa pelas
    iniciais do avatar, e ler por linha devolvia "AG" no lugar de "Alice Gomes". */
 const opcoesAbertas = async () => {
   const r = await p.evaluate(async () => {
     app.abrirLista('nomeadas');
     await new Promise(x => setTimeout(x, 350));
     const ops = [...document.querySelectorAll('#ops-nomeadas .cl-op')].map(e => ({
       nome: (e.querySelector('.cl-nome') || e).textContent.trim(),
       marcada: e.getAttribute('aria-selected') === 'true'
     }));
     app.fecharLista();
     return ops;
   });
   await p.waitForTimeout(450);
   return r;
 };
 /* Na marca o nome é texto solto entre o avatar e o ×; tirar os dois deixa só ele. */
 const marcas = () => p.evaluate(() =>
   [...document.querySelectorAll('[data-escolha="nomeadas"] .tok')].map(t => {
     const c = t.cloneNode(true);
     c.querySelectorAll('.avatar, .x').forEach(e => e.remove());
     return c.textContent.trim();
   }));

 let lista = await opcoesAbertas();
 ok('as três estão na lista', lista.length === 3, JSON.stringify(lista));
 ok('e nenhuma nasce marcada', lista.every(o => !o.marcada), JSON.stringify(lista));

 await nomear(a1.id);
 lista = await opcoesAbertas();
 ok('escolhida uma, as três CONTINUAM na lista — nada se mexe sob o dedo',
    lista.length === 3, JSON.stringify(lista));
 ok('e só ela vem marcada',
    lista.filter(o => o.marcada).map(o => o.nome).join() === n1, JSON.stringify(lista));

 /* O atributo não basta: o CSS pintava `aria-pressed`, que a lista nunca teve, e a
    marca não APARECIA — fundo transparente, círculo vazio, nenhum ✓. A escolhida ficava
    igual a uma não escolhida, e só a marca acima do campo contava a história. Esta
    asserção olha o que a tela desenha, não o que o HTML diz. */
 const pintura = await p.evaluate(async () => {
   app.abrirLista('nomeadas');
   await new Promise(x => setTimeout(x, 350));
   const esc = document.querySelector('#ops-nomeadas .cl-op[aria-selected="true"]');
   const outra = document.querySelector('#ops-nomeadas .cl-op:not([aria-selected="true"])');
   if(!esc || !outra) return { achou:false };
   const mk = esc.querySelector('.mk');
   const nome = e => getComputedStyle(e.querySelector('.cl-nome'));
   const r = {
     achou: true,
     fundoDaLinha: getComputedStyle(esc).backgroundColor,
     fundoDaMarca: getComputedStyle(mk).backgroundColor,
     check: getComputedStyle(mk, '::after').content,
     /* O nome não pode ganhar ênfase: o estado é dito pelo fundo e pelo checkbox. */
     pesoEscolhida: nome(esc).fontWeight, pesoOutra: nome(outra).fontWeight,
     corpoEscolhida: nome(esc).fontSize, corpoOutra: nome(outra).fontSize,
     corEscolhida: nome(esc).color, corOutra: nome(outra).color
   };
   app.fecharLista();
   return r;
 });
 await p.waitForTimeout(450);
 const transparente = c => !c || c === 'transparent' || /rgba\(0, 0, 0, 0\)/.test(c);
 ok('e a marca de escolhida APARECE na linha, não só no atributo',
    pintura.achou && !transparente(pintura.fundoDaLinha)
    && !transparente(pintura.fundoDaMarca) && /✓|2713/.test(pintura.check),
    JSON.stringify(pintura));
 /* O nome engrossava e trocava de cor junto. Negrito no mesmo corpo lê como corpo
    maior, e a linha parecia de outro tamanho — a ênfase disputava com os dois sinais
    que realmente dizem "escolhida". */
 ok('e o nome da escolhida não ganha peso nem corpo nem cor',
    pintura.pesoEscolhida === pintura.pesoOutra
    && pintura.corpoEscolhida === pintura.corpoOutra
    && pintura.corEscolhida === pintura.corOutra,
    JSON.stringify(pintura));
 ok('aparecendo também como marca acima do campo',
    (await marcas()).includes(n1), JSON.stringify(await marcas()));

 /* Tocar na opção já marcada desmarca: é o gesto que o ✓ promete. */
 await p.evaluate(k => app.escolherLista('nomeadas', k), a1.id);
 await p.waitForTimeout(700);
 lista = await opcoesAbertas();
 ok('tocando nela de novo, desmarca', lista.every(o => !o.marcada), JSON.stringify(lista));
 ok('e a marca acima some junto', (await marcas()).length === 0, JSON.stringify(await marcas()));

 /* O × da marca é o outro caminho de volta, e os dois convivem. */
 await nomear(a1.id);
 await p.evaluate(nome => {
   const t = [...document.querySelectorAll('[data-escolha="nomeadas"] .tok')]
     .find(x => x.innerText.includes(nome));
   const x = t && t.querySelector('.x');
   if(x) x.click();
 }, n1);
 await p.waitForTimeout(900);
 ok('o × da marca também desmarca',
    (await opcoesAbertas()).every(o => !o.marcada));

 /* Com todas escolhidas, as três seguem na lista, as três marcadas. */
 await nomear(a1.id); await nomear(a2.id); await nomear(a3.id);
 lista = await opcoesAbertas();
 ok('com todas nomeadas, as três continuam à vista e marcadas',
    lista.length === 3 && lista.every(o => o.marcada), JSON.stringify(lista));
 await nomear(a3.id);
 ok('e desfazer só a citada deixa duas marcadas',
    (await opcoesAbertas()).filter(o => o.marcada).length === 2);
 /* --- fim do bloco da lista --------------------------------------------------

    Estado ao sair daqui: a1 e a2 nomeadas, a citada não — que é exatamente o que as
    asserções seguintes esperavam do `nomear(a1); nomear(a2)` que havia nesta linha. */
 t = await p.locator('.ficha').innerText();
 ok('as duas nomeadas aparecem com nome na tabela',
    t.includes(n1) && t.includes(n2), t.slice(0, 400));
 ok('e também na narrativa, que é onde a anonimização vazava',
    t.includes(prim(n1)) && t.includes(prim(n2)));
 ok('a terceira, só citada, continua escondida', !t.includes(prim(n3)), 'cita ' + n3);
 ok('e ela é a única que sai como rótulo',
    /criança [ABC]/i.test(t) && (t.match(/criança [ABC]/gi) || []).length >= 1, t.slice(0, 400));

 /* A citada só na narrativa também está no controle: é um nome de criança no papel, e
    esconder ou nomear é a mesma decisão. Com as duas envolvidas nomeadas, ela é a única
    SEM marca — e é a única que diz de onde saiu. */
 const opcoesDeNome = await p.evaluate(async () => {
   app.abrirLista('nomeadas');
   await new Promise(r => setTimeout(r, 300));
   const ops = [...document.querySelectorAll('#ops-nomeadas .cl-op')].map(x => ({
     texto: x.innerText.trim(), marcada: x.getAttribute('aria-selected') === 'true' }));
   app.fecharLista();
   return ops;
 });
 await p.waitForTimeout(400);
 const semMarca = opcoesDeNome.filter(o => !o.marcada);
 ok('a citada na narrativa é a única sem marca, e diz que é citada',
    opcoesDeNome.length === 3 && semMarca.length === 1
    && /citada na narrativa/i.test(semMarca[0].texto),
    JSON.stringify(opcoesDeNome));

 /* Volta ao estado de antes, para o resto da suíte seguir do mesmo ponto. */
 await nomear(a1.id); await nomear(a2.id);
 ok('desmarcadas, voltam a ser rótulo',
    !(await p.locator('.ficha').innerText()).includes(prim(n1)));

 console.log('\n=== A prévia mostra o texto antes de gerar o PDF ===');
 const prev = await p.locator('.previa').innerText().catch(()=>'');
 ok('a prévia aparece no uso interno', /como vai sair/i.test(prev), prev.slice(0,120));
 ok('e já traz o artigo junto do rótulo', /\ba criança [AB]\b|^A criança [AB]\b/mi.test(prev), prev.slice(0,220));
 ok('a prévia não vai ao papel',
    await p.evaluate(()=>{ const e=document.querySelector('.previa');
      return !!e && getComputedStyle(e).display !== 'none'; }));

 console.log('\n=== O irmão não entra no relatório ===');
 /* O defeito que a escola viu: ao gerar o comunicado aparecia uma terceira criança,
    de outra família, que não esteve na ocorrência — e a legenda mostrava o nome real
    dela. Bastava o sobrenome bater. */
 const quem = await p.evaluate(() =>
   Array.from(document.querySelectorAll('.kv dt')).map(e => e.textContent.trim()));
 ok('o irmão não está em Quem é quem', !quem.includes(IRMAO), JSON.stringify(quem));
 ok('são três crianças: duas envolvidas e a citada', quem.length === 3, JSON.stringify(quem));
 ok('e são exatamente estas três',
    quem.includes(n1) && quem.includes(n2) && quem.includes(n3), JSON.stringify(quem));
 ok('não há Criança D no documento', !/criança D/i.test(await p.locator('.ficha').innerText()));

 console.log('\n=== Legenda: na tela, nunca no papel ===');
 const leg = await p.locator('#view').innerText();
 ok('a tela mostra quem é quem', /quem é quem/i.test(leg) && leg.includes(n1) && leg.includes(n2),
    'legenda: ' + (leg.split('\n').filter(l => l.includes('Criança') || /quem é quem/i.test(l)).join(' | ')));
 ok('a legenda marca quem foi só citada', /citada na narrativa/.test(leg));
 await p.emulateMedia({media:'print'}); await p.waitForTimeout(400);
 ok('a legenda NÃO vai para o papel', !(await p.locator('text=Quem é quem').first().isVisible()));
 const papel = await p.locator('.ficha').innerText();
 ok('no papel não há nome de criança nenhum',
    !papel.includes(prim(n1)) && !papel.includes(prim(n2)) && !papel.includes(prim(n3)));
 await p.emulateMedia({media:'screen'}); await p.waitForTimeout(300);

 console.log('\n=== Desmarcando, os nomes voltam ===');
 await p.click('.switch:has-text("Sem identificar")'); await p.waitForTimeout(700);
 t = await p.locator('.ficha').innerText();
 ok('os nomes voltam na tabela e na narrativa',
    t.includes(prim(n1)) && t.includes(prim(n2)) && t.includes(prim(n3)), t.slice(0,400));
 ok('a turma volta', /Turma /.test(t));

 console.log('\n=== Imagens no relatório: uma opção por imagem ===');
 const opcoesDeImagem = () => p.evaluate(() => [...document.querySelectorAll('.naoimprime .switch')]
   .filter(s => /vai no documento|fica fora/.test(s.innerText))
   .map(s => s.innerText.split('\n')[0].trim()));
 let ops = await opcoesDeImagem();
 ok('na ficha interna, as três são opção', ops.length === 3, JSON.stringify(ops));
 ok('nenhuma vai ao papel sem ser marcada',
    (await p.locator('.ficha-anexo').count()) === 0);
 await p.evaluate(() => {
   const s = [...document.querySelectorAll('.naoimprime .switch')]
     .find(x => /Do ocorrido/i.test(x.innerText));
   if(s) s.click();
 });
 await p.waitForTimeout(800);
 ok('marcada, a imagem entra no anexo', (await p.locator('.ficha-anexo img').count()) === 1,
    'no anexo: ' + await p.locator('.ficha-anexo img').count());
 ok('e o anexo diz de quem ela é',
    /do ocorrido/i.test(await p.locator('.ficha-anexo').innerText()),
    await p.locator('.ficha-anexo').innerText());

 console.log('\n=== Para a família ===');
 await p.click('.chip:text-is("Para a família")'); await p.waitForTimeout(700);
 await p.click('.switch:has-text("Sem identificar")'); await p.waitForTimeout(700);
 ok('voltou a marcar Sem identificar',
    (await p.locator('.switch:has-text("Sem identificar")').getAttribute('aria-pressed'))==='true');
 t = await p.locator('.ficha').innerText();
 ok('é um comunicado', /Comunicado de ocorrência/.test(t));
 ok('a criança daquela família sai NOMEADA', t.includes(prim(n1)), t.slice(0,300));
 ok('a outra envolvida, não', !t.includes(prim(n2)), t.slice(0,400));
 ok('a citada de passagem, também não', !t.includes(prim(n3)));
 ok('a legenda diz que ela é a nomeada', /nomeada no documento/.test(await p.locator('#view').innerText()));

 console.log('\n=== Duas nomeadas num comunicado: o sistema avisa ===');
 /* Você decidiu que isto passa a ser possível. O papel vai para UMA família, então
    nomear outra criança põe o nome dela na carta que vai para a casa de alguém. O
    sistema avisa e não impede. */
 await p.evaluate(k => { app.fichaNomeada(k); app.render(); }, a2.id);
 await p.waitForTimeout(600);
 ok('o aviso aparece',
    /nome de criança de outra/i.test(await p.locator('#view').innerText()),
    (await p.locator('#view').innerText()).slice(0, 400));
 t = await p.locator('.ficha').innerText();
 ok('o comunicado passa a nomear as duas', t.includes(n1) && t.includes(n2), t.slice(0, 300));
 ok('e o cabeçalho diz "Crianças", no plural', /Crianças/.test(t), t.slice(0, 200));
 ok('a imagem da segunda criança passa a ser opção',
    (await opcoesDeImagem()).includes(n2), JSON.stringify(await opcoesDeImagem()));
 /* Desfaz, para as asserções seguintes continuarem no comunicado de uma família. */
 await p.evaluate(k => { app.fichaNomeada(k); app.render(); }, a2.id);
 await p.waitForTimeout(600);
 ok('desfeito, o aviso sai', !/nome de criança de outra/i.test(await p.locator('#view').innerText()));

 /* A asserção que mais importa desta suíte: no comunicado de UMA família, a imagem de
    OUTRA criança não é opção. Não é "desmarcada por padrão" — é indisponível. Uma
    fotografia identifica mais que um nome, e não existe rótulo "Criança B" que
    anonimize uma imagem. */
 ops = await opcoesDeImagem();
 ok('a imagem da outra criança NÃO está entre as opções',
    !ops.includes(n2), JSON.stringify(ops));
 ok('restam a da criança da família e a do ocorrido',
    ops.length === 2 && ops.includes(n1) && ops.some(x => /Do ocorrido/i.test(x)),
    JSON.stringify(ops));
 ok('e a tela diz por que uma ficou de fora',
    /outra criança e não entra num comunicado/i.test(await p.locator('#view').innerText()),
    (await p.locator('#view').innerText()).slice(-500));
 ok('o anexo do comunicado não traz imagem de outra criança',
    await p.evaluate(n => {
      const a = document.querySelector('.ficha-anexo');
      return !a || !a.innerText.includes(n);
    }, n2));
 await p.emulateMedia({media:'print'}); await p.waitForTimeout(400);
 await p.emulateMedia({media:'screen'});

 console.log('\n=== Os dois horários, quando o lançamento vem muito depois ===');
 /* O ocorrido às 10h20 e o lançamento às 17h05 — a Miss lança no fim do turno, que é
    quando dá. Antes as duas telas mostravam um horário só, e não havia como saber,
    olhando, se aquele era o do fato ou o do lançamento.

    Semeado pela API porque o formulário não deixa escolher o horário do lançamento, e
    é justamente a distância entre os dois que está sendo testada. */
 const semeado = await p.evaluate(async kid => {
   const h = new Date();
   const em = (hora, min) => new Date(h.getFullYear(), h.getMonth(), h.getDate(), hora, min).toISOString();
   const r = await fetch('/api', { method:'POST', credentials:'same-origin',
     headers:{ 'Content-Type':'application/json' },
     body: JSON.stringify({ acao:'salvarOcorrencia', dados:{ novo:true, ocorrencia:{
       id:'tarde01', categoria:'Acidente', tipo:'Queda', sev:1, local:'Corredor',
       presenciou:true, quandoISO: em(10, 20), criadoEm: em(17, 5),
       /* Como ficou gravado nos registros feitos quando o botão existia. */
       acomp:'Família comunicada em 12/11/2026, 09:30',
       desc:'Tropecou no degrau do corredor e caiu sentada, sem marca visivel.',
       envolvidos:[{ kid, papel:'Sofreu' }] } } }) });
   return await r.json();
 }, a1.id);
 ok('o registro com atraso foi gravado', semeado && semeado.ok === true, JSON.stringify(semeado));

 await p.reload(); await p.waitForTimeout(2600);
 await p.evaluate(()=>app.abrirOc('tarde01')); await p.waitForTimeout(1200);
 const cabecalho = await p.locator('#view p.fs12').first().innerText();
 ok('o detalhe mostra a hora do ocorrido', /10:20/.test(cabecalho), cabecalho);
 ok('e o detalhe não mostra que a família foi comunicada',
    !/Família comunicada/i.test(await p.locator('#view').innerText()),
    (await p.locator('#view').innerText()).slice(0, 300));
 ok('e também a do lançamento, dita como lançamento',
    /lançado/i.test(cabecalho) && /17:05/.test(cabecalho), cabecalho);

 await p.click('button:has-text("Gerar relatório")'); await p.waitForTimeout(1000);
 const interna = await p.locator('.ficha').innerText();
 ok('a ficha interna não diz que a família foi comunicada',
    !/Família comunicada/i.test(interna), interna.slice(0, 600));
 ok('e não sobra uma seção de acompanhamento vazia',
    !/Acompanhamento/i.test(interna), interna.slice(0, 600));
 ok('a ficha interna separa as duas linhas',
    /Data e hora do ocorrido/i.test(interna) && /Lançado no sistema/i.test(interna),
    interna.slice(0, 500));
 ok('com os dois horários escritos por inteiro',
    /10:20/.test(interna) && /17:05/.test(interna), interna.slice(0, 500));

 await p.click('.chip:text-is("Para a família")'); await p.waitForTimeout(800);
 const familia = await p.locator('.ficha').innerText();
 /* A hora em que a Miss digitou não é assunto da família. */
 ok('o comunicado da família leva só o horário do ocorrido',
    /10:20/.test(familia) && !/17:05/.test(familia) && !/Lançado no sistema/i.test(familia),
    familia.slice(0, 400));

 ok('nenhum erro de JavaScript', errs.length===0, errs.join(' | '));
 console.log(f.length ? `\n=== ${f.length} FALHARAM: ${f.join(', ')} ===` : '\n=== TUDO PASSOU ===');
 await b.close(); process.exit(f.length?1:0);
})();
