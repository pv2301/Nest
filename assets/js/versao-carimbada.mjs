/* Qual versão este código É. Escrito por `npm run versao`, junto com
   assets/versao.json, e com o mesmo commit nos dois.

   Existe porque a pergunta "este aparelho está rodando a última versão?" não tem
   resposta se o app só souber o que o SERVIDOR serve. Antes a versão em uso vinha de
   buscar o versao.json no boot — ou seja, do servidor —, e comparar isso com o
   versao.json de novo era comparar o servidor consigo mesmo: sempre igual. Um aparelho
   servindo index.html e os js do cache lia o versao.json novo, não via diferença
   nenhuma e seguia rodando código velho em silêncio.

   Carimbado aqui, o commit viaja DENTRO do código. A comparação passa a ser código ×
   servidor, e um aparelho atrasado é detectável qualquer que seja o motivo: cache
   teimoso, proxy no caminho, app guardado na tela inicial.

   Ressalva, a mesma do carimbador: o commit gravado é o ANTERIOR à publicação, porque
   o desta só existe depois dela. Não atrapalha — os dois arquivos levam a mesma
   string, e a pergunta é se o código que roda é o que o servidor serve, não qual é o
   número dele.

   Não editar à mão: o teste de atualização confere que o número e o commit daqui são
   os mesmos do assets/versao.json e do package.json, e um carimbo pela metade reprova
   a suíte.

   `VERSAO` é o número que a tela mostra, para gente ler. Quem compara versões é o
   `COMMIT`: dois builds podem levar o mesmo número se alguém editar o package.json
   sem publicar, e o commit não mente. */

export const VERSAO = '0.1.2';
export const COMMIT = 'd3b23bb';
export const PUBLICADO = '2026-12-02T02:45:12';
