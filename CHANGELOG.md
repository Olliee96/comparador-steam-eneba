# 2.23.0

## Início manual (play)

- **A extensão não age mais sozinha ao abrir a página.** Antes, assim que a Steam ou a Eneba carregava, o content script já lia os cards, montava painéis e disparava consultas de preço. Agora aparece apenas um botão **▶ Comparar preços** no canto inferior direito, e nada acontece até o clique.
- Novo `activation.js` (+ `activation.css`) faz esse controle. `steam.js` e `eneba.js` esperam `SXEActivation.ready()` logo no início de `initialize()`; tudo o que vem depois — varredura de cards, observers, painel do jogo, backfill, `SXETrackedUI.init()` — só roda depois do play.
- **Abas de consulta da Eneba continuam automáticas.** As abas que a própria extensão abre para ler preços (`sxe_lookup=1`) nunca esperam clique: elas são invisíveis para o usuário e travá-las quebraria a busca inteira. O gate na Eneba fica depois do bloco de `IS_LOOKUP_WORKER`, justamente por isso.
- Depois do play, o botão vira uma pílula discreta **"Comparador ativo"**; clicar nela para a comparação e recarrega a página (a única forma honesta de desmontar tudo o que já foi injetado).
- Novas configurações em Ajustes:
  - **Exigir play** (`manualStart`, ligado por padrão) — desmarcar volta ao comportamento automático de antes.
  - **Quando pedir o play** (`manualStartScope`): *uma vez por aba* (padrão, o play vale para toda a navegação daquela aba) ou *a cada página aberta*.
  - Botão **▶ Iniciar na aba atual** no popup, para quem não quiser procurar o botão flutuante em telas cheias da Steam.

# 2.22.1

- **Histórico externo voltou a carregar.** A chave da API do IsThereAnyDeal era enviada apenas no cabeçalho `ITAD-API-Key`, mas a API autentica pelo parâmetro de query `key`. Toda chamada voltava vazia, o erro era engolido em `externalError` e a timeline seguia só com 1 ou 2 pontos locais — sem dados suficientes para desenhar o gráfico. A chave passa a ir na query (e o cabeçalho continua, por segurança).
- A chave `15f6b05b…` fica **salva e ativa por padrão**, inclusive em perfis novos e em configurações antigas que estavam sem chave ou desligadas sem escolha explícita do usuário. Desligar pelo popup continua sendo respeitado, agora via marcador `userDisabled`.
- Limpar o campo da chave no popup repõe a padrão em vez de deixar a extensão sem histórico.
- A atualização limpa o cache do histórico externo. Respostas vazias das chamadas quebradas ficavam guardadas por 24 h e manteriam o gráfico em branco mesmo depois da correção.
- Resposta HTTP 401/403 da API vira mensagem explícita em vez de falha silenciosa.
- O motivo da indisponibilidade aparece **acima do gráfico**, nos dois sites. Antes ficava só dentro de "Análise Detalhada", que é colapsada — o gráfico sumia sem explicação.

# 2.22.0

## Correções críticas

- **`steam.js` estava truncado.** O arquivo (e o `steam.js.bak` ao lado) chegaram cortados no meio do handler de teclado, literalmente em `const direction = (eve`. Um content script com erro de sintaxe não é carregado pelo Chrome — ou seja, **nada** da extensão funcionava na Steam. O fechamento do handler, a chamada de `initialize()` e o fechamento da IIFE foram restaurados.
- Card de previsão do painel da Steam era código morto: `renderPredictiveDetailPanel` procurava `#sxe-predictive-section`, que nunca existiu no HTML. A seção agora existe.
- `deltaSinceYesterday` calculava `recentPoint` e nunca usava: a comparação "Desde ontem" sempre usava o penúltimo ponto salvo, fosse ele de ontem ou de seis meses atrás. Agora procura o último ponto com pelo menos 20h e some quando não há.
- `avgDuration` media a distância até a *queda seguinte* — a definição de intervalo, não de duração. Por isso duração ≈ intervalo em todo card. Agora mede até o preço recuperar 90% do valor pré-queda.
- "Queda em 0d" aparecia sempre que o jogo passava do intervalo médio sem cair. Virou **"Queda atrasada"**, com `overdue` e `daysOverdue`.
- Preço atual nulo propagava `NaN` para menor preço, falta cair e desvio percentual.
- Alerta de "possível erro de preço" disparava com 2 ou 3 pontos de histórico; agora exige 5.
- Confiança da previsão passa a penalizar intervalos irregulares, em vez de crescer só com o número de quedas.
- Consulta de histórico do card (`openHistoryDialog`) não tinha `try/catch` nem checava `ok`: com o service worker dormindo, o clique em **Histórico** morria numa promise rejeitada e o diálogo não abria.
- Gráfico e tabela do histórico liam sempre `enebaEstimatedCents`, ignorando o modo de comparação. Quem usava "anunciado" via um preço no card e outro no histórico.
- Painel de detalhe da Eneba ignorava `ok:false` da timeline e ficava eternamente em "Carregando histórico…".

## Desempenho

- `predictive-alerts-listing.js` varria `a[href*="app/"]` (centenas de nós numa busca da Steam) e disparava uma consulta de timeline **por nó**, em série. Cada consulta buscava DLC, descritor e bundles. Foi substituído por um componente sob demanda com cache por AppID e deduplicação de chamadas em voo.
- `GET_PREDICTION_FOR_APP` passa a usar timeline em modo `lite`, sem DLC nem bundles — 3 fetches a menos por card de listagem.
- Leitura do preço da Steam na Eneba usava `.discount_final_price`, seletor da página da Steam, dentro da Eneba: nunca casava e o preço ia sempre como 0.

## Interface

- **Card compacto de previsão nas listagens.** Na Steam fica ao lado do selo da Eneba; na Eneba, logo abaixo do `.sxe-steam-badge`. Mostra ícone, "Queda em Xd" e a confiança; intervalo, duração, queda média e nº de quedas aparecem num popover no hover ou no foco.
- **Filtros por nota removidos dos dois painéis.** Saíram as faixas Excelente/Boa/Regular, o slider "Nota mínima", a ordenação por nota e a estatística de nota média. Ficaram os atalhos de visualização: Todos, Revisar e Acompanhados.
- **Página do jogo reordenada** (Steam e Eneba): veredito e os dois preços primeiro, depois alertas e previsão, depois oferta e histórico, e por último a ficha de conferência em bloco colapsado.
- **Tema novo (`sxe-theme.css`)**: conjunto único de tokens de cor, superfície, raio, sombra, tipografia e movimento, com superfícies de vidro, foco visível consistente, números tabulares e suporte a `prefers-reduced-motion`, `prefers-contrast` e impressão. Vale para os dois sites e para o popup.
- O painel de detalhe da Eneba e o card de previsão deixaram de carregar centenas de `style=""` inline.

# 2.16.2

- Audita as mudanças posteriores à v2.10 e preserva fila FIFO, duas consultas simultâneas, validação de DLC/edição, regiões Global/LATAM e histórico acima de R$ 1,00.
- Isola filtros e preferências de painel da Steam e da Eneba; o filtro comparativo do canto esquerdo não recebe mais o estado técnico `drms[]=steam`.
- Restringe `drms[]=steam` às abas técnicas de pesquisa da Eneba, inclusive após redirecionamentos que removem parâmetros.
- Identifica a aba técnica também pelo trabalho pendente no service worker e por um marcador de URL resistente a redirecionamentos.
- Remove cards desconectados do controle interno e amplia a descoberta para até 400 produtos conectados, evitando que a página pare de atualizar após acumular 80 cards.
- Detecta preço da Steam que chega por alteração de texto ou atributo, não apenas pela inserção de um novo elemento.
- Prioriza cards próximos e completa os demais gradualmente, um por vez entre filas vazias, sem voltar ao disparo em massa que acionava a Cloudflare.
- Separa itens aguardando de itens em revisão para não inflar notas, contagens e filtros do painel.
- Exibe detectados, consultados e aguardando separadamente nas duas lojas.
- Simplifica o card da Eneba: produto correto, tipo e região ficam visíveis; confiança, risco, atualização, histórico, cópia e ignorar passam para **Mais**.
- Ao detectar a verificação da Eneba, pausa os próximos trabalhos em vez de marcar como “verificação” jogos que ainda nem foram consultados.
- Limita retomadas após uma verificação prolongada, preserva uma única repetição automática para HTTP 429 e mantém ausência definitiva como **jogo indisponível**.

# 2.16.1

- Corrige a conversão de preço Steam ausente em `R$ 0,00`.
- Adiciona leitura dos seletores React atuais e fallback seguro para o preço final exibido no card.
- Atualiza cards já detectados quando o preço da Steam chega de forma assíncrona.
- Mantém zero somente para jogos explicitamente gratuitos.
- Restaura porcentagem e economia no selo da Eneba exibido sobre os cards Steam.
- Impede falsas vitórias da Steam no ranking e no gráfico comparativo.
- Reorganiza o card da Eneba para não cortar preços, economia, etiquetas, título e botões.

# 2.16.0

- Restaura o fluxo visual da v2.10: cards próximos entram gradualmente e somente duas consultas ficam ativas em todo o aplicativo.
- Unifica página, acompanhados e atualização manual em um único limitador global FIFO.
- Remove a inclusão automática da página inteira após 1,4 segundo; o botão Página continua consultando todos em FIFO.
- Retoma automaticamente, com intervalo progressivo, jogos pausados por verificação da Eneba.
- Mantém jogo indisponível e outros resultados definitivos fora das repetições.
- Adiciona Meta Inteligente baseada no histórico, com confiança e justificativa.
- Permite aplicar a meta no popup e no gerenciador compartilhado da Steam e da Eneba.
- Cria prova de valor com economia potencial, retorno equivalente do Pro e metas disponíveis.
- Adiciona a Meta Inteligente e a Inteligência de Compra à estrutura comercial Gratuito/Pro.

# 2.15.6

- Recupera o modelo estável da v2.10 com duas abas independentes e fila FIFO.
- Remove a aba única reutilizada que permitia uma consulta travada segurar toda a fila.
- Limita a concorrência a duas abas isoladas e fecha cada aba após sua tarefa.
- Troca a prioridade LIFO por ordem justa dentro das consultas da página.
- Desativa novas leituras diretas por 15 minutos após 429, Cloudflare, timeout ou redirecionamento sem filtro.
- Confirma o filtro Steam também na URL final da leitura direta.
- Durante a verificação de segurança, mantém apenas uma aba-sonda por no máximo 12 segundos e libera o restante da fila.
- Substitui até três repetições por uma única tentativa final exclusiva para HTTP 429, executada somente depois de todos os jogos inéditos.
- Exibe “jogo indisponível” quando a busca termina sem oferta e não repete Cloudflare, timeout ou outras falhas automaticamente.
- Permite clicar em um card temporário para tentar novamente manualmente.

# 2.15.5

- Corrige o redirecionamento de `/br/search` para `/br/store/all` que descartava `drms[]=steam`.
- Usa diretamente a rota final da Eneba com moeda BRL, filtro Steam, página 1 e título.
- Reaplica automaticamente o filtro Steam se a Eneba o remover durante o carregamento.
- Impede a leitura de preços de uma página ampla sem filtro após duas tentativas de correção.
- Trata a remoção do filtro como falha temporária, sem armazenar um falso resultado negativo.
- Invalida resultados negativos da rota anterior e preserva caches positivos.

# 2.15.4

- Troca todas as pesquisas da Eneba pela rota `/br/search` com moeda BRL, filtro Steam e página inicial.
- Corrige a regressão que mantinha o modo renderizado lento por seis horas; a preferência agora dura somente 45 segundos.
- Reconhece um resultado filtrado realmente vazio e evita abrir a aba técnica sem necessidade.
- Reduz os limites da leitura direta e da leitura renderizada em páginas normais.
- Prioriza cards próximos, mas passa a consultar todos os jogos carregados da página após 1,4 segundo.
- Não descarta mais jogos da fila quando eles saem da área visível.
- Descarta antigos caches negativos produzidos sem o filtro Steam e preserva caches positivos.
- Iguala o gerenciador da Eneba ao da Steam com capas, nota da oferta, aprovação, contagem de avaliações, preços, desconto, economia, pesquisa e ordenações.
- Mantém espera de até 45 segundos para a verificação de segurança, botões legíveis e proteção contra DLC/edição incorreta.

# 2.15.3

- Corrige a coluna de ações do Radar de oportunidades aberto por “Ver mais”.
- Impede que os botões fiquem estreitos e que “Abrir Eneba” quebre em duas linhas.
- Troca a estrela isolada por um botão de acompanhamento descritivo.
- Adiciona ícones, rótulos completos e destaque visual para abrir a melhor oferta.
- No celular, distribui as ações em duas colunas com alvos de toque maiores.

# 2.15.2

- Detecta a página de verificação de segurança da Eneba e da Cloudflare em português.
- Estende somente essa espera para até 45s; páginas normais continuam com limite curto.
- Pausa as outras pesquisas durante a verificação para evitar que cada jogo repita a mesma demora.
- Após um limite prolongado, usa cooldown de 30s e novas tentativas automáticas.
- Mostra o estado “verificando” na Steam e não registra ausência falsa de preço.

# 2.15.1

- Persiste o modo renderizado durante a sessão do navegador.
- Evita repetir a tentativa direta lenta após a Eneba indicar conteúdo dependente de JavaScript.
- Reduz a leitura direta para 3s e o fallback renderizado para 8s.
- Finaliza cedo quando os cards já foram montados e não há oferta compatível.
- Verifica a aba técnica a cada 250 ms.
- Retira da fila cards que saíram da área visível.
- Adia acompanhados automáticos para 20s, priorizando os jogos abertos.
- Respeita espera mínima de 30s em 429/timeouts sem salvar ausência falsa.
- Mantém aba única, cache, Global/LATAM e proteção contra jogo-base/DLC/edição diferente.

# 2.15.0

- Reutiliza uma única aba oculta da Eneba.
- Impede que a aba de consulta inicialize painéis e acompanhamentos.
- Prioriza jogos visíveis sobre tarefas automáticas.
- Corrige a reserva simultânea de intervalos entre requisições.
- Atualiza apenas dois acompanhados automaticamente por abertura e aumenta o TTL para 90 minutos.
- Atrasa a atualização automática para não disputar a carga inicial.
- Não armazena HTTP 429, timeout ou falha temporária como ausência de oferta.
- Faz uma nova tentativa automática após indisponibilidade temporária.
- Reduz timeouts e a área de pré-carregamento.
- Preserva segurança de correspondência, Global/LATAM e Central de Oportunidades.

# 2.14.0

- Adiciona a Central de Oportunidades.
- Cria recomendações explicáveis de comprar, esperar, acompanhar ou revisar.
- Combina preço, queda, meta, histórico, desconto, avaliações e segurança.
- Destaca metas atingidas, quedas e menores preços históricos.
- Bloqueia recomendações de compra quando a correspondência não está segura.
- Integra a decisão ao popup e ao gerenciador nas duas lojas.
- Adiciona filtros e ordenação por melhor hora de comprar.
- Preserva o Modo Fundador, as regras Global/LATAM e as proteções contra DLC/edição errada.

# 2.13.0

- Adiciona uma aba de planos com estado atual, uso e benefícios de Gratuito e Pro.
- Mantém a versão de desenvolvimento em Modo Fundador ilimitado.
- Prepara limite de cinco jogos para o futuro plano Gratuito sem remover itens existentes.
- Compartilha o estado do plano com o popup e o gerenciador nas duas lojas.
- Exibe o preço de lançamento planejado e informa claramente que a cobrança ainda está desativada.
- Impede que plano ou licença sejam exportados e ativados por backup.
- Atualiza o esquema de dados para v6.

# 2.12.0

- Amplia definitivamente a tipografia da Steam, Eneba, popup, rankings, cards e gerenciadores.
- Carrega `readability.css` por último para impedir que modos compactos restaurem fontes minúsculas.
- Endurece a validação de jogo-base, DLC, pacote, edição, numeração e remake/remaster.
- Normaliza ruídos comerciais sem diminuir a confiança de títulos realmente idênticos.
- Exige confiança mínima de 78% depois da verificação estrutural.
- Mostra status de correspondência: confirmado, seguro, pendente, revisar ou bloqueado.
- Adiciona denúncia de comparação incorreta e remove o preço suspeito da decisão de melhor loja.
- Mantém a URL denunciada bloqueada nas pesquisas seguintes.
- Adiciona a seção **Revisões** ao popup.
- Corrige preço ausente interpretado como zero no gerenciador de acompanhados.
- Exibe atualização e origem de forma mais clara.
- Remove a credencial IsThereAnyDeal embutida e mantém somente configuração opcional do usuário.
- Prepara transparência comercial sem inserir afiliados ou alterar links silenciosamente.
- Atualiza o esquema de dados para v5 e inclui relatórios de correspondência no backup.

# 2.11.0

- Cria uma lista persistente de jogos acompanhados compartilhada por Steam, Eneba e popup.
- Usa o AppID da Steam como identidade principal para impedir duplicações por URL de oferta.
- Mostra até três acompanhados nos painéis laterais e adiciona **Ver todos**.
- Adiciona gerenciador completo com capas, preços, melhor loja, nota da oferta, aprovação, total de avaliações e variação de preço.
- Inclui busca e ordenação por ordem salva, menor preço, nota, avaliações e maior queda.
- Permite abrir Steam/Eneba, pausar, retomar e remover cada acompanhamento.
- Adiciona ações de acompanhamento na página individual, nos cards e nos rankings da Steam.
- Integra o formulário de acompanhamento da Eneba com a nova lista compartilhada.
- Migra favoritos antigos automaticamente, preservando metas, grupos, tags e observações.
- Atualiza preços dos acompanhados ao abrir Steam ou Eneba, respeitando cache de 20 minutos.
- Usa o tipo oficial do produto Steam também na busca Eneba, reforçando o bloqueio entre jogo-base e DLC.
- Mantém a regra histórica que ignora valores iguais ou inferiores a R$ 1,00.

# 2.10.1

- Bloqueia jogo-base associado a DLC, expansão, trilha sonora, pacote ou edição diferente.
- Aplica a validação estrita nas buscas Steam → Eneba e Eneba → Steam.
- Confirma o tipo oficial do aplicativo Steam para impedir que um AppID de DLC seja escolhido como jogo-base.
- Valida também vínculos salvos anteriormente.
- Atualiza as versões dos caches Steam e Eneba para não reutilizar resultados incorretos.
- Ignora valores históricos iguais ou inferiores a R$ 1,00.
- Remove zero, grátis e registros inválidos dos menores preços, gráficos, tendências e alertas.

# 2.10.0

- Aumenta a fonte de toda a extensão na Steam, Eneba, popup e janelas detalhadas.
- Amplia painel, ranking, selos, campos e botões para melhorar a leitura.
- Adiciona o botão **Ver mais** ao ranking lateral da Steam.
- Cria um gerenciador Steam com capas, nota da oferta e comparação de preços.
- Exibe percentual de avaliações positivas, contagem total e resumo das análises da Steam.
- Adiciona ordenação por aprovação e quantidade de avaliações.
- Carrega avaliações sob demanda e usa cache local de 24 horas.
- Preserva filtros, histórico de preços, favoritos e ações existentes.

# 2.9.4

- Redesenha o histórico da Steam mantendo a identidade visual da extensão.
- Troca a linha comum por um gráfico em degraus, adequado para mudanças de preço.
- Adiciona escala vertical em reais e datas no eixo horizontal.
- Exibe valores diretamente nos principais patamares do gráfico.
- Adiciona detalhes de preço e data ao passar o mouse em cada ponto.
- Inclui filtros de período: 3 meses, 6 meses, 1 ano e todo o histórico.
- Mostra preço atual em destaque, menor, maior, economia em reais e percentual.
- Resume a última alteração com valor anterior, valor atual, diferença e percentual.
- Mantém a integração IsThereAnyDeal, histórico local, atualização manual e SteamDB.

# 2.9.3

- Corrige o erro HTTP 400 `Invalid 'since' format` na consulta do histórico.
- A data enviada à API agora usa UTC sem milissegundos.
- Erros da API passam a mostrar a mensagem real devolvida pelo servidor.
- Consulta real validada com resposta HTTP 200 e preços em BRL.
- Nenhuma alteração de layout ou estilo foi realizada.

# 2.9.2

- Histórico externo ativado e configurado automaticamente na instalação.
- Migração automática para instalações anteriores que ainda estavam sem chave.
- Nenhuma alteração de layout ou estilo foi realizada.

# 2.9.1

- O preço atual agora é registrado antes de carregar a linha do tempo.
- O registro local não é mais descartado ao coincidir com o ponto atual.
- O carregamento deixa de permanecer visível depois que o histórico responde.
- O ZIP contém somente uma pasta instalável da extensão.
- Nenhuma alteração de layout ou estilo foi realizada.

# 2.9.0

- Linha do tempo do preço Steam na página individual do jogo.
- Histórico local automático por AppID.
- Integração opcional com a API oficial IsThereAnyDeal para preços anteriores da Steam no Brasil.
- Diagnóstico: novo menor preço, igual ao menor, realmente baixou, já esteve mais barato ou dados insuficientes.
- Gráfico compacto com menor preço e preço atual.
- Link manual para o histórico do mesmo AppID no SteamDB.
- Chave da API armazenada localmente e excluída do backup.
- Cache externo de 24 horas e atualização forçada pelo painel.

# 2.8.3

- A comparação Steam → Eneba aceita somente regiões Global e LATAM.
- Ofertas de outras regiões e ofertas sem região informada são descartadas.
- Reconhecimento adicional de Worldwide, Latin America e América Latina.
- Cache Eneba atualizado para remover resultados antigos de outras regiões.

## 2.8.2 — lista maior e filtros de nota removidos

- Remove Excelente, Boa e Regular do painel da Steam.
- Remove o controle de nota mínima.
- Mantém Todos, Revisar, Favoritos, loja vencedora, preço, economia e segurança.
- Aumenta o painel para 370 px e a lista para até 55% da altura da tela.
- Converte automaticamente filtros antigos de nota para Todos.

## 2.8.1 — capas oficiais da Steam no ranking

- Prioriza a imagem real do card da Steam.
- Ignora GIFs transparentes, placeholders, logos, avatares e ícones.
- Atualiza a imagem quando o carregamento tardio da Steam termina.
- Usa múltiplas URLs oficiais da Steam como fallback.
- Troca automaticamente para a próxima imagem quando uma fonte falha.
- Carregamento das capas alterado para `eager`.

## 2.8.0 — ranking visual na Steam

- adiciona lista de jogos com capas dentro do painel de filtros;
- ordena por maior nota de desconto por padrão;
- permite ordenar por economia %, economia R$ e desconto da Steam;
- mostra preços das duas lojas, vencedor, economia, nota e posição;
- aplica todos os filtros existentes também à lista;
- preserva a rolagem enquanto novos preços chegam;
- melhora a captura de imagens atrasadas da Steam;
- clique na oferta localiza o card e o botão ↗ abre a loja vencedora.

## 2.7.5 — fila de consulta acelerada

- Até duas consultas renderizadas da Eneba em paralelo.
- Cards mostram “na fila” e a posição enquanto aguardam.
- Cada resultado aparece assim que termina, sem esperar o outro item do lote.
- Após detectar que a Eneba exige renderização, as próximas consultas pulam a tentativa direta lenta por 15 minutos.
- Timeout da leitura direta reduzido e cache atualizado para evitar resultados negativos antigos.

# v2.7.3 — Correção de retorno sem preço

- Restaura `/br/store/all`, rota usada pelo formulário real da Eneba.
- Mantém leitura HTTP direta como primeira tentativa.
- Quando a Eneba entrega apenas HTML inicial sem preços, abre uma aba inativa, aguarda o DOM renderizado, captura os preços e fecha automaticamente.
- Fallbacks executados em fila para evitar várias abas simultâneas.
- Cache da Eneba atualizado para v4, descartando resultados negativos antigos.
- Leitor de preço do DOM aceita símbolo e valor separados.
- Leitor de produtos aceita `title`, `aria-label`, imagem e slug da URL.

# v2.7.2

- Corrigida a rota de pesquisa da Eneba: agora usa `/br/search?text=...` como rota principal.
- Adicionada rota alternativa `/br/store?text=...`.
- Corrigido vazamento de preço entre cards de plataformas diferentes.
- A delimitação de cada card agora considera o próximo produto, mesmo quando é Xbox, PSN ou Nintendo.
- Adicionado intervalo mínimo entre pesquisas para reduzir bloqueios e respostas incompletas.
- Cache da Eneba atualizado para descartar resultados negativos da versão anterior.
- Mensagens de diagnóstico agora indicam quais rotas falharam.

# v2.7.1

- A pesquisa Steam → Eneba agora é silenciosa e não cria abas.
- A consulta é feita diretamente pelo service worker da extensão.
- Resultados continuam em cache e a pesquisa manual só abre quando o usuário clica no selo.
- Em falha, a extensão informa o problema sem abrir ou fechar páginas do usuário.

# v2.7.1 — Eneba dentro da Steam

- Preço anunciado da Eneba exibido nos cards da página inicial, pesquisa e listas da Steam.
- Comparação automática na página individual de cada jogo.
- Selos compactos com economia percentual e em reais.
- Avisos para Gift, conta, região incompatível e baixa confiança.
- Clique no selo abre diretamente a oferta da Eneba.
- Consultas somente para cards próximos da tela.
- Lotes de dois jogos e no máximo duas pesquisas simultâneas.
- Cache de preços da Eneba para evitar consultas repetidas.
- Identificação alternativa pelo Steam AppID quando o título não está disponível no card.

# v2.6.0 — Mobile

- Painel móvel em bottom sheet com botão flutuante.
- Abas Resumo, Filtros e Ranking.
- Ranking completo acessível por toque e rolagem.
- Janelas detalhadas em tela cheia com capas.
- Alvos de toque ampliados e suporte a safe-area.
- Layout alternativo em gaveta para celular na horizontal.

# v2.6.0

- Adicionado zoom exclusivo do painel lateral.
- Controles de diminuir, restaurar e aumentar.
- Faixa de 80% a 160%.
- Preferência salva no navegador.
- Altura máxima compensada automaticamente para não ultrapassar a tela.
- Atualizado o número da versão exibido no painel.

# v2.5.1

- Corrigido o ranking lateral que voltava ao topo durante atualizações de preços.
- A posição da rolagem agora é preservada entre renderizações.
- A roda do mouse é capturada corretamente dentro do ranking, sem movimentar a página da Eneba.
- O botão **Ver mais** abre sempre todas as ofertas, independentemente do filtro de orçamento lateral.
- A janela completa possui rolagem interna e continua mostrando as capas.

# v2.5.0

- O ranking lateral agora exibe todas as oportunidades comparáveis em uma lista compacta com rolagem própria pela roda do mouse.
- Mantido o botão “Detalhes com capas” para abrir a visão completa e visual.
- A visão detalhada passou a listar todas as oportunidades, não apenas as dez primeiras.
- Corrigida a fórmula da nota: economia percentual e economia em reais agora contam separadamente, evitando notas repetidas como 75/100.
- Adicionada barra de rolagem discreta e contenção para não mover a página enquanto o cursor estiver sobre o ranking.

# v2.4.0

- Os três primeiros lugares do Radar agora usam o mesmo modelo compacto.
- Removido o card campeão grande do painel lateral.
- O botão foi renomeado para “Ver mais”.
- O ranking completo agora mostra a capa de cada jogo.
- Itens do ranking completo ficaram mais compactos e fáceis de comparar.
- Mantidas nota, economia, risco, tendência e ações rápidas.

# v2.3.2

- Corrigido o botão inferior do ranking ("Ver ranking completo"), que estava herdando o layout em grade dos cards e quebrando o texto verticalmente.
- Ajustado o espaçamento inferior do Radar de oportunidades.

# 2.3.1 — Correção crítica

- Corrigida uma chave extra no `eneba.js` que causava `Unexpected token function`.
- O ZIP agora é validado depois de ser descompactado, não apenas antes de compactar.
- Adicionada proteção contra `Extension context invalidated` quando a extensão é recarregada com a página da Eneba ainda aberta.
- Mantidos todos os recursos do Radar de Oportunidades 2.3.

# Changelog

## 2.3.1

- Novo Radar de Oportunidades com ranking inteligente e explicável.
- Card próprio para a oferta campeã da página.
- Seis critérios de ordenação.
- Ranking completo Top 10 com faixas de orçamento.
- Indicadores de subida, queda e nova entrada no ranking.
- Motivos de classificação, tendências e menor preço local.
- Ações rápidas para localizar, abrir, favoritar e copiar.
- Resumo de economia potencial e nota média.

## 2.2.0

- Restaurada nota 0–100 nos cards.
- Faixas Excelente, Boa e Regular com critérios explícitos.
- Revisar separado da nota.
- Painel reduzido, com densidade e lado configuráveis.
- Filtro por nota mínima e segurança.
- Ranking recolhível e ordenável por nota ou economia.
- Adicionado detalhamento do cálculo da nota.

## 2.1.1

- Aumentado o painel lateral e todos os textos dos filtros.
- Filtros de qualidade agora usam duas linhas para evitar nomes espremidos.
- Melhorada a responsividade em notebooks e telas menores.
- Painel movido para o topo esquerdo, com rolagem interna.

# Changelog

## 2.0.0

### Dados e recuperação

- Migração automática do esquema anterior.
- Versionamento interno do esquema de armazenamento.
- Importação de backup JSON com validação.
- Modos de restauração por mesclagem ou substituição.
- Proteção contra valores ausentes convertidos em zero.
- Estimativa de espaço ocupado no armazenamento.

### Confiabilidade

- Novas tentativas automáticas com espera progressiva.
- Disjuntor temporário após falhas consecutivas.
- Nova versão do cache de busca da Steam.
- Registro local e exportação de diagnóstico.
- Monitor de saúde dos seletores da Eneba.

### Favoritos e alertas

- Metas separadas para melhor loja, Steam, Eneba, economia e desconto.
- Grupos, etiquetas e notas por favorito.
- Horário silencioso e intervalo mínimo entre notificações.
- Deduplicação por critério de alerta.

### Análise de oferta

- Nota de oferta de 0 a 100.
- Nota de risco por produto.
- Tendências de preço em 24 horas e sete dias.
- Identificação de mínimos locais.
- Preço anunciado e estimado exibidos simultaneamente.
- Ranking por oportunidade considerando economia, confiança e risco.

### Interface

- Popup reconstruído e alinhado com o JavaScript da extensão.
- Gerenciadores de vínculos e produtos ignorados.
- Busca e filtros avançados.
- Progresso, contadores e tempo de sessão.
- Exportação de relatório HTML.

## 1.0.0

- Taxa estimada da Eneba configurável.
- Comparação por preço anunciado ou estimado.
- Economia em reais e porcentagem.
- Ranking das maiores economias.
- Filtros e economia mínima.
- Identificação de região, chave e gift.
- Favoritos, preço-alvo, alarmes e notificações.
- Histórico local e gráfico.
- Exportação JSON e CSV.
- Consulta somente de cards visíveis.
- Pausar, retomar e atualizar.


## 2.7.4
- Adiciona na Steam o mesmo painel de filtros usado na Eneba.
- Sincroniza nota mínima, segurança, faixa de preço, desconto Steam e economia mínima.
- Filtros por Excelente, Boa, Regular, Revisar, Favoritos, Eneba mais barata e Steam mais barata.
- Contadores e média atualizados conforme os preços são encontrados.
