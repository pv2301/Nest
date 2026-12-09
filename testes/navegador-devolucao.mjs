/* Devolver um registro para correção, de ponta a ponta.

   Esta suíte nasceu de uma pergunta simples — "a devolução funciona?" — cuja
   resposta era não. O botão existia e marcava um `status` que um único lugar do
   código lia, para desenhar uma etiqueta. Nada mais acontecia:

   - o motivo era descartado: a caixa de texto ao lado era lida só pela ciência;
   - a edição NÃO reabria. Um registro só chega à gestão depois da ciência da Miss,
     e a regra de quem corrige fechava com a primeira ciência — então a autora
     recebia de volta um registro que não podia tocar, com a tela dizendo
     "Registro travado pela ciência" enquanto o aviso prometia "edição reaberta";
   - o registro não saía da fila de quem devolveu;
   - ninguém era avisado;
   - a marca nunca saía depois da correção;
   - e a auditoria registrava "Editou registro".

   Por isso o teste segue a cadeia inteira com três pessoas de verdade, cada uma
   entrando pela tela de login: a Miss que escreve, a Miss da turma da criança que dá
   ciência, e a gestão que devolve. Uma cadeia com ciência dada é o caso que estava
   quebrado; uma com um elo só não prova nada.

   Sem demonstração de propósito: as turmas e as Misses são criadas aqui para que a
   cadeia seja previsível — a Miss da Turma Roxa é a única Miss da Turma Roxa.

   Precisa de um servidor local novo. `npm run test:navegador` cuida disso. */

import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');

const BASE = process.env.BASE_TESTE || 'http://localhost:8222/';
let f = []; const ok = (n,c,x) => { if(c) console.log('  OK '+n);
  else { f.push(n); console.log('  XX '+n+(x?'\n       '+x:'')); } };

const SENHA_G = 'Gestora2026', SENHA_A = 'Autora2026', SENHA_C = 'Ciencia2026';
const texto = p => p.locator('#view').innerText();
const tela  = p => p.evaluate(() => document.getElementById('view').dataset.tela);
const escolher = (p, id, v) => p.evaluate(([i, x]) => app.escolherLista(i, x), [id, v]);

const api = (p, acao, dados) => p.evaluate(([a, d]) =>
  fetch('/api', { method:'POST', headers:{'Content-Type':'application/json'},
    credentials:'same-origin', body: JSON.stringify({ acao:a, dados:d }) })
    .then(r => r.json()), [acao, dados || {}]);

/* Troca de usuário pelo caminho real: a chave é derivada no navegador a partir da
   senha, então entrar pela API exigiria repetir o algoritmo dentro do teste. */
async function entrarComo(p, login, senha){
  await p.evaluate(() => app.sair()); await p.waitForTimeout(1400);
  const btn = p.locator('button:text-is("Entrar")');
  if(await btn.count()){ await btn.first().click(); await p.waitForTimeout(700); }
  await p.fill('#f-login', login); await p.fill('#f-senha', senha);
  await p.click('button[type=submit]'); await p.waitForTimeout(2300);
  const agora = p.locator('text=Agora não');
  if(await agora.count()){ await agora.click(); await p.waitForTimeout(900); }
}

async function criarMiss(p, nome, login, senha, turma){
  await p.evaluate(() => app.sair()); await p.waitForTimeout(1400);
  /* Recarrega antes de cadastrar: a tela de criar conta só oferece as turmas que o
     app tem em memória, e as turmas foram criadas depois que este app subiu. Sem
     isto a Miss nasce sem turma, a cadeia não passa por ela, e o caso que esta
     suíte existe para testar deixa de acontecer — silenciosamente. */
  await p.goto(BASE); await p.waitForTimeout(1600);
  await p.click('button:text-is("Criar conta")'); await p.waitForTimeout(800);
  await p.fill('#c-nome', nome); await p.waitForTimeout(250);
  await p.fill('#c-login', login);
  await p.fill('#c-senha', senha); await p.fill('#c-senha2', senha);
  /* A turma do cadastro é um campo com lista, id `nc-turma` — como todo campo de
     formulário desde que a escola pediu um controle só. */
  await escolher(p, 'nc-turma', turma); await p.waitForTimeout(350);
  await p.click('button[type=submit]'); await p.waitForTimeout(2400);
}

(async () => {
 const b = await chromium.launch();
 const ctx = await b.newContext({ viewport:{ width:430, height:900 } });
 const p = await ctx.newPage();
 const errs = []; p.on('pageerror', e => errs.push(e.message));

 await p.goto(BASE); await p.waitForTimeout(1600);
 await p.fill('#g-nome','Tallita Lima'); await p.fill('#g-senha', SENHA_G);
 await p.fill('#g-senha2', SENHA_G); await p.fill('#g-codigo','424242');
 await p.click('button[type=submit]'); await p.waitForTimeout(2300);
 await p.click('text=Agora não'); await p.waitForTimeout(900);

 /* Duas turmas e uma criança: a autora é da Amarela, a criança é da Roxa, então a
    cadeia passa obrigatoriamente pela Miss da Roxa antes da gestão. */
 await api(p, 'salvarTurma', { turma:{ id:'t-roxa',    nome:'Roxa' } });
 await api(p, 'salvarTurma', { turma:{ id:'t-amarela', nome:'Amarela' } });
 await api(p, 'salvarAluno', { novo:true,
   aluno:{ id:'k-roxa-1', nome:'Benício Teste', turma:'Roxa', ativo:true } });

 await criarMiss(p, 'Alice Autora',  'alice.autora',  SENHA_A, 'Amarela');
 await entrarComo(p, 'tallita.lima', SENHA_G);
 await api(p, 'atualizarConta', { login:'alice.autora',
   patch:{ status:'ativo', aprovadoPor:'tallita.lima' } });

 await criarMiss(p, 'Clara Ciencia', 'clara.ciencia', SENHA_C, 'Roxa');
 await entrarComo(p, 'tallita.lima', SENHA_G);
 await api(p, 'atualizarConta', { login:'clara.ciencia',
   patch:{ status:'ativo', aprovadoPor:'tallita.lima' } });

 /* A cadeia inteira depende disto: sem a Miss da Roxa ativa, o registro iria direto
    à gestão e o caso que estava quebrado — devolver DEPOIS de uma ciência — não
    seria exercitado. Já aconteceu uma vez, por um campo de turma não preenchido. */
 const contas = await api(p, 'contas', {});
 ok('as duas Misses estão ativas, cada uma na sua turma',
    ['alice.autora:Amarela', 'clara.ciencia:Roxa'].every(x =>
      ((contas.dados || []).some(c => c.login === x.split(':')[0]
        && c.turma === x.split(':')[1] && c.status === 'ativo'))),
    JSON.stringify((contas.dados || []).map(c => [c.login, c.turma, c.status])));

 /* ---------------------------------------------------- 1. a Miss registra */
 console.log('\n=== A autora registra ===');
 await entrarComo(p, 'alice.autora', SENHA_A);
 ok('a autora entrou', /Registrar ocorrência/.test(await texto(p)), (await texto(p)).slice(0, 120));

 await p.evaluate(() => app.iniciar('completo')); await p.waitForTimeout(800);
 await escolher(p, 'cat', 'Incidente');  await p.waitForTimeout(300);
 await escolher(p, 'tipo', 'Mordida');   await p.waitForTimeout(300);
 await escolher(p, 'sev', '2');          await p.waitForTimeout(300);
 await p.evaluate(() => app.irPasso(2)); await p.waitForTimeout(700);
 await escolher(p, 'kids', 'k-roxa-1');  await p.waitForTimeout(400);
 await escolher(p, 'papel-0', 'Sofreu'); await p.waitForTimeout(300);
 await p.evaluate(() => app.irPasso(3)); await p.waitForTimeout(600);
 await escolher(p, 'local', 'Pátio externo'); await p.waitForTimeout(350);
 await p.fill('#w-desc', 'Houve uma mordida no braço durante a brincadeira.');
 await p.waitForTimeout(400);
 await p.evaluate(() => app.enviar()); await p.waitForTimeout(3000);

 const ocId = await p.evaluate(async () => {
   const r = await fetch('/api', { method:'POST', headers:{'Content-Type':'application/json'},
     credentials:'same-origin', body: JSON.stringify({ acao:'ocorrencias', dados:{} }) });
   const j = await r.json();
   return (j.dados || []).map(o => o.id)[0] || '';
 });
 ok('o registro foi gravado', !!ocId, JSON.stringify(ocId));

 const cadeia = await p.evaluate(async i => {
   const r = await fetch('/api', { method:'POST', headers:{'Content-Type':'application/json'},
     credentials:'same-origin', body: JSON.stringify({ acao:'ocorrencias', dados:{} }) });
   return (((await r.json()).dados || []).find(o => o.id === i) || {}).chain || [];
 }, ocId);
 ok('a cadeia passa pela Miss da turma da criança antes da gestão',
    cadeia[0] && /Clara/.test(cadeia[0].nivel) && cadeia[0].st === 'now',
    JSON.stringify(cadeia));

 /* ------------------------------------- 2. a Miss da turma dá ciência */
 console.log('\n=== A Miss da turma da criança dá ciência ===');
 await entrarComo(p, 'clara.ciencia', SENHA_C);
 await p.evaluate(() => app.ir('ciencia')); await p.waitForTimeout(1200);
 ok('o registro chegou à fila dela', /Mordida/.test(await texto(p)), (await texto(p)).slice(0, 200));
 await p.evaluate(i => app.abrirOc(i), ocId); await p.waitForTimeout(1200);
 await p.evaluate(i => app.darCiencia(i), ocId); await p.waitForTimeout(2600);

 /* ------------------------------------------------- 3. a gestão devolve */
 console.log('\n=== A gestão devolve ===');
 await entrarComo(p, 'tallita.lima', SENHA_G);
 await p.evaluate(() => app.ir('ciencia')); await p.waitForTimeout(1200);
 ok('o registro subiu para a gestão', /Mordida/.test(await texto(p)), (await texto(p)).slice(0, 200));

 await p.evaluate(i => app.abrirOc(i), ocId); await p.waitForTimeout(1200);
 const btnDev = p.locator('button:text-is("Devolver para correção")');
 ok('há o botão de devolver', (await btnDev.count()) === 1, (await texto(p)).slice(-400));
 await btnDev.click(); await p.waitForTimeout(800);

 ok('o diálogo pede o que precisa ser ajustado',
    /O que precisa ser ajustado/.test(await texto(p)), (await texto(p)).slice(-400));

 console.log('\n=== O motivo é obrigatório ===');
 await p.evaluate(() => app.confirmarDevolucao()); await p.waitForTimeout(1200);
 ok('devolver sem motivo é recusado na tela',
    /Escreva o que precisa ser ajustado/.test(await texto(p)), (await texto(p)).slice(-300));
 ok('e o registro NÃO foi devolvido',
    await p.evaluate(async () => {
      const r = await fetch('/api', { method:'POST', headers:{'Content-Type':'application/json'},
        credentials:'same-origin', body: JSON.stringify({ acao:'ocorrencias', dados:{} }) });
      return !((await r.json()).dados || []).some(o => o.devolucao);
    }));

 /* O servidor cobra a mesma regra, para um cliente que pule a tela não escapar. */
 const semMotivo = await api(p, 'devolverOcorrencia', { id: ocId, motivo:'oi' });
 ok('e o servidor recusa sozinho, sem a tela',
    semMotivo.ok === false && semMotivo.codigo === 'sem_motivo', JSON.stringify(semMotivo));

 console.log('\n=== Devolver com o motivo ===');
 const MOTIVO = 'Falta dizer em que parte do pátio aconteceu.';
 await p.fill('#dev-motivo', MOTIVO); await p.waitForTimeout(300);
 /* Digitar não redesenha a tela, de propósito — redesenhar tiraria o foco do campo.
    Então o aviso de erro precisa sair à mão, senão continua cobrando o motivo
    enquanto a pessoa escreve exatamente o motivo. */
 ok('o erro some assim que a pessoa escreve',
    !/Escreva o que precisa ser ajustado/.test(await texto(p)), (await texto(p)).slice(-300));
 await p.evaluate(() => app.confirmarDevolucao()); await p.waitForTimeout(2800);

 ok('volta para a fila de ciência depois de devolver', (await tela(p)) === 'ciencia',
    await tela(p));
 ok('e o registro SAI da fila de quem devolveu',
    !/Mordida/.test(await texto(p)), (await texto(p)).slice(0, 300));

 await p.evaluate(i => app.abrirOc(i), ocId); await p.waitForTimeout(1200);
 ok('o registro aparece como devolvido', /Devolvido para correção/.test(await texto(p)),
    (await texto(p)).slice(0, 300));
 ok('o motivo está no registro, para quem abrir', (await texto(p)).includes(MOTIVO));
 ok('e a cadeia diz que aquele elo devolveu',
    /Devolveu para correção/.test(await texto(p)), (await texto(p)).slice(-500));

 /* ---------------------------------------- 4. a autora é avisada */
 console.log('\n=== A autora é avisada, como pendência ===');
 await entrarComo(p, 'alice.autora', SENHA_A);
 ok('a aba Início marca a pendência',
    /1/.test(await p.locator('.tabbar button:has-text("Início") .cnt').innerText()
             .catch(() => '')),
    await p.locator('.tabbar').innerText().then(x => x.replace(/\n/g, ' · ')));
 ok('o início tem a seção do que voltou para ela',
    /devolvido para a sua correção/i.test(await texto(p)), (await texto(p)).slice(0, 400));
 ok('e o registro aparece uma vez só, não repetido em Meus registros',
    (await p.locator('#view .item:has-text("Mordida")').count()) === 1,
    (await texto(p)).slice(0, 500));

 await p.evaluate(i => app.abrirOc(i), ocId); await p.waitForTimeout(1200);
 ok('o registro aberto mostra o motivo', (await texto(p)).includes(MOTIVO),
    (await texto(p)).slice(0, 400));
 ok('com quem devolveu', /Tallita/.test(await p.locator('#aviso-devolucao').innerText()),
    await p.locator('#aviso-devolucao').innerText().catch(() => ''));
 ok('e o botão de corrigir está ali, no aviso',
    (await p.locator('#aviso-devolucao button:text-is("Corrigir registro")').count()) === 1,
    await p.locator('#aviso-devolucao').innerText().catch(() => ''));
 ok('e NÃO diz mais que o registro está travado pela ciência',
    !/travado pela ciência/i.test(await texto(p)),
    'era o defeito central: a gestão devolvia e a autora não podia tocar no registro');

 /* ---------------------------------------- 5. corrige e volta a andar */
 console.log('\n=== Corrige, e o registro volta a andar ===');
 await p.evaluate(i => app.corrigirRegistro(i), ocId); await p.waitForTimeout(1300);
 ok('a correção abre de verdade', (await tela(p)) === 'wizard', await tela(p));
 await p.evaluate(() => app.irPasso(3)); await p.waitForTimeout(700);
 await p.fill('#w-desc', 'Houve uma mordida no braço na area de areia do patio externo.');
 await p.waitForTimeout(400);
 await p.evaluate(() => app.enviar()); await p.waitForTimeout(3200);

 const depois = await p.evaluate(async i => {
   const r = await fetch('/api', { method:'POST', headers:{'Content-Type':'application/json'},
     credentials:'same-origin', body: JSON.stringify({ acao:'ocorrencias', dados:{} }) });
   return ((await r.json()).dados || []).find(o => o.id === i) || null;
 }, ocId);
 ok('a devolução se encerra', !!depois && !depois.devolucao, JSON.stringify(depois && depois.devolucao));
 ok('a autoria sobreviveu à correção', !!depois && depois.autorLogin === 'alice.autora',
    JSON.stringify(depois && depois.autorLogin));
 ok('o elo volta a aguardar',
    !!depois && (depois.chain || []).some(c => c.st === 'now'),
    JSON.stringify(depois && depois.chain));
 ok('a autora fica travada outra vez',
    /travado pela ciência/i.test(await p.locator('#view').innerText()),
    (await texto(p)).slice(0, 400));

 ok('e a aba Início da autora não marca mais pendência',
    (await p.locator('.tabbar button:has-text("Início") .cnt').count()) === 0,
    await p.locator('.tabbar').innerText().then(x => x.replace(/\n/g, ' · ')));

 await entrarComo(p, 'tallita.lima', SENHA_G);
 await p.evaluate(() => app.ir('ciencia')); await p.waitForTimeout(1300);
 ok('e quem pediu o ajuste o recebe de volta na fila',
    /Mordida/.test(await texto(p)), (await texto(p)).slice(0, 300));

 console.log('\n=== Auditoria ===');
 const aud = await api(p, 'auditoria', { limite:60 });
 const linhas = ((aud.dados || {}).linhas || []).filter(l => l.acao === 'devolve_ocorrencia');
 ok('a devolução tem ação própria na auditoria', linhas.length === 1,
    JSON.stringify(((aud.dados || {}).linhas || []).slice(0, 5).map(l => l.acao)));
 ok('e leva o motivo junto', linhas[0] && String(linhas[0].detalhe || '').includes(MOTIVO),
    JSON.stringify(linhas[0]));

 ok('nenhum erro de JavaScript', errs.length === 0, errs.join(' | '));

 await b.close();
 if(f.length){ console.log(`\n=== ${f.length} FALHARAM: ` + f.join(', ') + ' ==='); process.exit(1); }
 console.log('\n=== TUDO PASSOU ===');
})();
