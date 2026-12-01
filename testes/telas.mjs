/* Como se chega em cada tela do app, num lugar só.

   Morava dentro de navegador-varredura.mjs. Saiu de lá quando uma segunda suíte
   precisou percorrer as mesmas telas — a do puxar-para-atualizar, que confere o gesto
   e o indicador em cada uma. Duas cópias desta lista divergiriam no primeiro écran
   novo, e aí uma das varreduras passaria a mentir que cobriu tudo.

   `TELAS` são as de depois do login; `TELAS_FORA`, as de antes. */

/* Como se chega em cada tela. As que precisam de contexto dizem como consegui-lo. */
export const TELAS = {
  home:       p => p.evaluate(() => app.ir('home')),
  lista:      p => p.evaluate(() => app.ir('lista')),
  ciencia:    p => p.evaluate(() => app.ir('ciencia')),
  novo:       p => p.evaluate(() => app.ir('novo')),
  gestao:     p => p.evaluate(() => app.ir('gestao')),
  visao:      p => p.evaluate(() => app.ir('visao')),
  painel:     p => p.evaluate(() => app.ir('painel')),
  calendario: p => p.evaluate(() => app.ir('calendario')),
  auditoria:  p => p.evaluate(() => app.ir('auditoria')),
  removidos:  p => p.evaluate(() => app.ir('removidos')),
  alunos:     p => p.evaluate(() => app.ir('alunos')),
  usuarios:   p => p.evaluate(() => app.ir('usuarios')),
  conta:      p => p.evaluate(() => app.ir('conta')),
  ajuda:      p => p.evaluate(() => app.ir('ajuda')),
  horario:    p => p.evaluate(() => app.ir('horario')),
  relacoes:   p => p.evaluate(() => app.ir('relacoes')),
  rapido:     p => p.evaluate(() => app.iniciar('rapido')),
  wizard:     p => p.evaluate(() => app.iniciar('completo')),

  async detalhe(p){
    await p.evaluate(() => app.ir('lista')); await p.waitForTimeout(700);
    await p.evaluate(() => { const i = document.querySelector('.item'); if(i) i.click(); });
  },
  async ficha(p){
    await TELAS.detalhe(p); await p.waitForTimeout(900);
    await p.evaluate(() => { const b = [...document.querySelectorAll('button')]
      .find(x => /Gerar relat/i.test(x.innerText)); if(b) b.click(); });
  },
  async aluno(p){
    await p.evaluate(() => app.ir('alunos')); await p.waitForTimeout(800);
    await p.evaluate(() => { const r = document.querySelector('.urow[onclick*="abrirAluno"]');
      if(r) r.click(); });
  },
  async turma(p){
    await p.evaluate(() => app.ir('alunos')); await p.waitForTimeout(800);
    await p.evaluate(() => { const r = document.querySelector('.urow[onclick*="abrirTurma"]');
      if(r) r.click(); });
  },
  async usuario(p){
    await p.evaluate(() => app.ir('usuarios')); await p.waitForTimeout(800);
    await p.evaluate(() => { const r = document.querySelector('.urow[onclick*="abrirUsuario"]');
      if(r) r.click(); });
  }
};

/* As telas de antes do login. São metade do caminho de quem esqueceu a senha, e
   ficariam de fora de uma varredura que só olha o app logado. Cada uma diz como se
   chega nela a partir da tela de entrada. */
export const TELAS_FORA = {
  entrada:  async p => { await p.goto(BASE); await p.waitForTimeout(1500);
    await instrumentar(p); },
  entrar:   async p => { await TELAS_FORA.entrada(p);
    const b = p.locator('button:text-is("Entrar")');
    if(await b.count()) await b.first().click(); },
  criar:    async p => { await TELAS_FORA.entrada(p);
    const b = p.locator('button:has-text("Criar conta")');
    if(await b.count()) await b.first().click(); },
  recuperar: async p => { await TELAS_FORA.entrar(p); await p.waitForTimeout(600);
    const b = p.locator('button:has-text("Esqueceu a senha")');
    if(await b.count()) await b.first().click(); }
};
