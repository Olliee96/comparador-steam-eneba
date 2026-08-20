# Relatório de auditoria e validação — v2.16.2

Data: 24/07/2026

## Referência comparada

- `comparador-steam-eneba-v2.10.0.zip`
- `comparador-steam-eneba-v2.10.1.zip`

A v2.10 usava duas abas independentes, fila FIFO e não repetia automaticamente ausências definitivas. A auditoria comparou as funções dos scripts principais e não encontrou função da v2.10 removida do código atual. As regressões encontradas vieram de estados compartilhados e interações entre patches posteriores.

## Regressões encontradas e corrigidas

- O filtro visual e as preferências de painel usavam as mesmas chaves na Steam e na Eneba. Uma loja podia alterar o canto esquerdo da outra.
- O conjunto da Steam guardava até 80 cards e não removia os desconectados. Depois desse limite, novos jogos podiam deixar de ser detectados ou atualizados.
- O observador da Steam reagia principalmente à inserção de elementos e podia perder preço renderizado como texto ou atributo.
- A prioridade por proximidade não completava automaticamente os demais jogos da página.
- A identificação da aba técnica dependia apenas de um parâmetro que a Eneba podia remover em um redirecionamento.
- Itens ainda aguardando consulta eram contados como **Revisar**, distorcendo filtros, notas e totais.
- O card da Eneba exibia informações demais antes de abrir **Mais**.

## Resultado

- `manifest.json`: válido e identificado como `2.16.2`.
- Scripts principais com sintaxe válida.
- Testes unitários e de regressão aprovados.
- Preço ausente, indefinido ou vazio permanece `null` e nunca vira zero.
- Preço zero continua permitido somente quando foi extraído explicitamente de um jogo gratuito.
- Seletores React atuais da Steam e fallback do texto nativo do card validados.
- Card já detectado recebe o preço assim que a renderização assíncrona da Steam termina.
- Cálculo do vencedor não usa mais conversão direta de `null` por `Number(...)`.
- Porcentagem e valor economizado voltam ao selo quando os dois preços são válidos.
- Card principal da Eneba mantém preços, economia e três ações visíveis; move confiança, risco, atualização, histórico, cópia, ignorar e detalhamento para **Mais**.
- Duas abas técnicas independentes, fechadas ao final de cada trabalho.
- Teste dinâmico confirmou duas tarefas ativas, a terceira aguardando e avanço automático assim que uma aba termina.
- Um limitador global impede que página, acompanhados e atualização manual ultrapassem duas consultas somadas.
- Ordem FIFO preservada entre jogos da página.
- Fluxo automático preserva a prioridade visual da v2.10: cards próximos entram primeiro.
- A página inteira não é disparada de uma vez; os cards restantes entram gradualmente, um por vez quando a fila fica livre.
- Cards removidos da página também saem do controle interno; novos cards continuam entrando até o limite de 400 produtos conectados.
- Mudanças de texto e atributos de preço da Steam iniciam uma nova leitura do card.
- Filtros e preferências da Steam e da Eneba usam chaves independentes.
- Aguardando e Revisar têm estados e contagens diferentes.
- A aba técnica é confirmada pelo service worker e por marcador na URL; páginas normais da Eneba não recebem reparo técnico de filtro.
- Uma verificação detectada pausa a fila antes de consumir os próximos jogos; eles continuam aguardando em vez de receber um falso estado de verificação.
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
node tests/test_v2162.js
```

Resultado:

```text
Testes da v2.16.2 aprovados.
```
