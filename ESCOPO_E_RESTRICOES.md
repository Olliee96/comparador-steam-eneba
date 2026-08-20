# Escopo e restrições do projeto — leia antes de sugerir novas ideias

Esta extensão roda **inteiramente no navegador do usuário**. Não existe servidor,
não existe conta de usuário, não existe banco de dados compartilhado — só
`chrome.storage.local` (dados privados do próprio usuário) e um service worker
(`background.js`) que usa `chrome.alarms` para tarefas periódicas locais (como
os alertas de queda de preço).

## Regra para novas sugestões

Antes de sugerir uma ideia nova, ela precisa passar neste teste:

**"Dá pra construir isso só com código rodando no navegador do usuário, sem
nenhum servidor nosso e sem sistema de conta/login?"**

- **Sim** → é uma sugestão válida.
- **Não, mas dá pra fazer com uma chave de API que o próprio usuário fornece**
  (ex: a API pública da Steam para sincronizar biblioteca) → válida, mas avisar
  claramente que depende de configuração extra do usuário.
- **Não, precisa de servidor/conta/infraestrutura nossa** (ex: mural
  comunitário, selos de reputação agregada, ranking entre amigos, qualquer
  coisa "compartilhada entre usuários") → **não sugerir como próximo passo**.
  Essas ideias exigiriam hospedagem, autenticação, moderação de conteúdo e
  conformidade com LGPD — é uma decisão de produto/negócio, não uma tarefa de
  código, e está fora do escopo atual.

## Também fora do escopo atual (decisão já tomada)

- **Piloto automático de compra** (finalizar checkout sozinho): risco real de
  dinheiro, provável violação dos termos de uso da Steam/Eneba, e frágil a
  qualquer mudança de layout. Não construir.
- **Expansão para outras lojas** (Nuuvem, GOG, Epic, etc.): o projeto continua
  focado só em Steam + Eneba por enquanto.
- **Expansão para outras plataformas** (app mobile, overlay de streamer,
  versão TV/Steam Deck, API pública): são produtos separados, não uma
  mudança nesta extensão.
- **Monetização** (cashback, parcerias pagas, assinatura, doação): decisão de
  negócio ainda não tomada — não implementar nada nessa linha sem alinhamento
  explícito antes.

## Ideias já avaliadas e não aprovadas (não sugerir de novo)

Do quadro de ideias (mockup de 41), estas já foram avaliadas e **não aprovadas
por enquanto**:

- **Sincronizar biblioteca real, completar coleção, custo por hora jogada,
  biblioteca compartilhada da família** — dependem de o usuário fornecer sua
  própria chave da API da Steam.
- **Busca em linguagem natural, resumo de review, pacote sob medida, "vale a
  pena a DLC"** — dependem de uma API de IA que gera custo por uso.
- **Narração completa e comando de voz** — viável com a API de voz do
  próprio Chrome (sem servidor nosso), mas é um esforço bem maior que as
  demais ideias do quadro.

Se o usuário topar arcar com a chave de API, o custo por uso, ou aceitar o
esforço maior, essas voltam a ser opções válidas — mas não oferecer de novo
por conta própria sem isso mudar.

## O que priorizar ao sugerir

Nessa ordem: **performance, confiabilidade, acessibilidade** (a principal) —
sempre sem perder informação já exibida, e construindo em cima do que o
código já tem em vez de propor reescritas grandes.
