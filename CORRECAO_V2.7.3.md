# Correção v2.7.3

## Causa
A v2.7.2 fazia a primeira consulta por rotas que podem devolver apenas a estrutura inicial da página. Como os produtos e preços são inseridos por JavaScript, o fetch encontrava HTML, mas não encontrava preço.

## Fluxo novo
1. Consulta direta em `/br/store/all?currency=BRL&text=...`.
2. Tenta rotas alternativas se necessário.
3. Se o HTML ainda não contiver ofertas, carrega a rota em uma aba inativa.
4. O content script aguarda os cards e preços renderizados.
5. O background recebe os candidatos e fecha a aba automaticamente.
6. O resultado é salvo em cache por uma hora.

A aba de fallback nunca recebe foco e as consultas são executadas uma por vez.
