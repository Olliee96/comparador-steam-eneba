# Relatório de validação — v2.16.0

Data: 24/07/2026

## Referência comparada

- `comparador-steam-eneba-v2.10.0.zip`
- `comparador-steam-eneba-v2.10.1.zip`

A v2.10 usava duas abas independentes, fila FIFO e não repetia automaticamente cada falha. Esses comportamentos foram recuperados sem remover as validações introduzidas depois.

## Resultado

- `manifest.json`: válido e identificado como `2.16.0`.
- Scripts principais com sintaxe válida.
- Testes unitários e de regressão aprovados.
- Duas abas técnicas independentes, fechadas ao final de cada trabalho.
- Teste dinâmico confirmou duas tarefas ativas, a terceira aguardando e avanço automático assim que uma aba termina.
- Um limitador global impede que página, acompanhados e atualização manual ultrapassem duas consultas somadas.
- Ordem FIFO preservada entre jogos da página.
- Fluxo automático restaurado ao modelo da v2.10: somente cards próximos entram na fila.
- A página inteira não é mais disparada automaticamente após 1,4 segundo.
- Apenas uma aba-sonda pode aguardar a Cloudflare; as demais tarefas são liberadas.
- Teste de Cloudflare confirmou que trabalhos ainda sem aba saem imediatamente da fila como espera temporária.
- Tempo máximo da sonda de segurança: 12 segundos.
- Leitura direta suspensa por 15 minutos após erro temporário, evitando repetição de 429 para cada título.
- Uma única tentativa final somente quando houve HTTP 429 e depois da fila inédita.
- Jogos pausados pela Cloudflare retornam gradualmente à fila após a verificação.
- Timeout comum e outros erros não repetem a consulta automaticamente.
- Busca concluída sem oferta exibe “jogo indisponível” e não entra novamente na fila.
- Meta Inteligente validada com histórico amplo, histórico curto e estimativa inicial.
- Plano Gratuito bloqueia a aplicação, enquanto Pro e Fundador mantêm o recurso liberado.
- Economia potencial e retorno equivalente do plano validados.
- Busca final validada com `drms[]=steam`.
- Proteções Global/LATAM, DLC/edição e histórico acima de R$ 1,00 preservadas.

## Comandos

```text
node --check background.js
node --check steam.js
node --check eneba.js
node --check popup.js
node --check tracked-ui.js
node tests/test_v2160.js
```

Resultado:

```text
Testes da v2.16.0 aprovados.
```
