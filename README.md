# Steam × Eneba Pro 2.16.2

## Auditoria da versão 2.16.2 — Steam, filtros e cobertura da página

- Compara o código atual com a base estável v2.10 e mantém as funções essenciais de pesquisa, correspondência, histórico, acompanhados e gerenciadores.
- Separa completamente o filtro visual da Steam, o filtro visual da Eneba e o filtro técnico `drms[]=steam`.
- O parâmetro `drms[]=steam` só é aplicado na aba técnica usada para consultar a Eneba; ele não altera a navegação nem o filtro do painel do usuário.
- Remove do controle interno cards que já saíram da página e aceita até 400 produtos conectados, evitando a interrupção que ocorria após 80 cards acumulados.
- Observa mudanças de texto e atributos de preço da interface atual da Steam.
- Consulta primeiro os cards próximos e completa o restante da página gradualmente, um jogo por vez quando a fila está livre.
- Mantém no máximo duas consultas simultâneas e a ordem FIFO, sem abrir todos os jogos de uma vez.
- Quando a Eneba entra em verificação, os próximos jogos permanecem aguardando e não são marcados como se também tivessem falhado.
- Distingue **aguardando**, **revisar**, **jogo indisponível**, erro temporário e HTTP 429.
- Simplifica o card da Eneba para três ações principais e deixa confiança, risco, atualização, histórico, cópia, ignorar e detalhamento da nota dentro de **Mais**.

## Correção da versão 2.16.1 — preço Steam e card Eneba

- Impede que um preço Steam ainda não carregado seja convertido em `R$ 0,00`.
- Reconhece os seletores de preço da interface React atual da Steam e usa o texto nativo do card como fallback.
- Atualiza o preço guardado assim que a Steam termina de renderizar o card, sem exigir recarregar a página.
- Só considera preço zero quando o card identifica explicitamente um jogo gratuito.
- Restaura porcentagem e valor economizado no card Steam quando as duas lojas têm preços válidos.
- Impede falsas vitórias da Steam e registros artificiais de preço zero.
- Reorganiza o card da Eneba em linhas responsivas para preço, economia, etiquetas e ações não serem cortados.

## Novidade da versão 2.16.0 — Inteligência de Compra

- Restaura o ritmo visual da v2.10: cards próximos entram primeiro na fila.
- Mantém no máximo duas consultas ativas em todo o aplicativo — página, acompanhados e atualização manual — e preserva a ordem FIFO.
- Remove o disparo em massa de toda a página após 1,4 segundo; a v2.16.2 completa a página gradualmente.
- O botão **Página** ainda coloca os demais jogos na fila, sempre respeitando o limite de duas consultas.
- Uma verificação da Eneba vira uma pausa recuperável: o jogo aguarda e retorna gradualmente à mesma fila quando o site liberar.
- Resultado definitivo sem oferta continua mostrando **jogo indisponível**, sem repetição.
- Adiciona **Meta Inteligente**, calculada pelo histórico local ou, enquanto ele é formado, por uma estimativa conservadora.
- Mostra confiança, método e economia necessária para atingir a meta.
- Permite aplicar a meta pelo popup e pelo gerenciador compartilhado da Steam e da Eneba.
- Soma a economia potencial encontrada entre as lojas e compara com o preço mensal planejado do Pro.
- Mantém Modo Fundador com os recursos Pro liberados durante a preparação comercial.

## Correção da versão 2.15.6 — fila inspirada na v2.10

- Restaura da v2.10 o processamento com duas abas técnicas independentes e isoladas.
- Mantém no máximo duas consultas simultâneas para melhorar a velocidade sem abrir dezenas de abas.
- Volta a respeitar FIFO: um jogo novo não passa na frente dos jogos que já estavam aguardando.
- Uma falha em um jogo encerra somente aquela tarefa e nunca bloqueia o restante da fila.
- Ao detectar Cloudflare, apenas uma aba aguarda por até 12 segundos; a outra é liberada e todos os jogos seguintes recebem estado temporário imediatamente.
- Um HTTP 429 ou “Just a moment…” desativa a leitura direta por 15 minutos, evitando uma requisição duplicada para cada jogo.
- Somente um HTTP 429 recebe uma última tentativa, depois que todos os jogos novos da página já foram processados.
- Cloudflare, timeout e outros erros não repetem automaticamente; o usuário ainda pode tocar para tentar de novo.
- Um resultado definitivo sem oferta mostra “jogo indisponível” e não é pesquisado novamente automaticamente.
- Mantém a rota final com `drms[]=steam`, regiões Global/LATAM e proteção contra DLC/edição.

## Correção da versão 2.15.5 — filtro Steam após redirecionamento

- Corrige o redirecionamento da Eneba que transformava `/br/search` em `/br/store/all` e removia `drms[]=steam`.
- A consulta técnica agora abre diretamente `/br/store/all` com `currency=BRL`, `drms[]=steam`, `page=1` e o título pesquisado.
- Antes de extrair qualquer preço, a extensão confirma que a URL final ainda contém o filtro Steam.
- Se a Eneba retirar o filtro durante o carregamento, a extensão o recoloca automaticamente.
- Se o site insistir em remover o filtro, a página ampla não é usada e nenhum preço de Xbox, PlayStation ou outro DRM entra na comparação.
- Resultados negativos produzidos pela rota anterior são invalidados; os preços positivos seguros são preservados.

## Correção da versão 2.15.4 — consultas completas e rápidas

- Usa sempre a busca oficial filtrada por Steam: `/br/search?currency=BRL&drms[]=steam&page=1&text=...`.
- Prioriza os jogos próximos da tela e, após 1,4 segundo, coloca também todos os outros jogos carregados da página na fila.
- Não remove mais uma consulta pendente quando o card sai da área visível durante a rolagem.
- Reduz a leitura direta para 2,5 segundos e reconhece uma busca filtrada vazia sem abrir desnecessariamente a aba técnica.
- Reduz de seis horas para 45 segundos a preferência pelo modo renderizado, permitindo voltar rapidamente à consulta direta quando a Eneba normaliza.
- Invalida somente antigos resultados negativos sem o filtro Steam; preços positivos já encontrados continuam preservados.
- Acelera a leitura da aba técnica em páginas normais, mantendo a espera especial de até 45 segundos apenas para a verificação de segurança.
- Leva ao “Ver mais” da Eneba capa, nota da oferta, aprovação e contagem de avaliações Steam, preços, desconto, economia, pesquisa e novas ordenações.
- Mantém os botões legíveis, regiões Global/LATAM e a proteção contra DLC, pacote ou edição incorreta.

## Correção da versão 2.15.3 — botões do “Ver mais”

- Corrige a grade do Radar de oportunidades, que reservava três colunas para quatro blocos.
- Cria uma coluna de ações estável no computador, sem botões estreitos ou texto quebrado.
- Substitui a estrela isolada por “Acompanhar” ou “Acompanhando”.
- Deixa as ações explícitas: “Localizar jogo”, “Abrir Steam/Eneba” e “Copiar oferta”.
- Organiza os botões em duas colunas no celular e em uma coluna nas telas muito estreitas.
- Mantém a verificação automática da Eneba, acompanhados, histórico acima de R$ 1,00 e proteção contra DLC/edição incorreta.

## Correção da versão 2.15.2 — verificação de segurança da Eneba

- Reconhece a página “Executando verificação de segurança” em português e os sinais equivalentes da Cloudflare.
- Aguarda até 45 segundos para a verificação terminar sozinha, sem pedir clique.
- Mantém apenas uma consulta ativa durante a verificação e deixa os outros jogos na fila.
- Quando o limite é atingido, pausa a fila por 30 segundos em vez de repetir a mesma demora em cada jogo.
- Exibe “verificando” no card para diferenciar a espera de segurança de um jogo sem oferta.
- Tenta novamente automaticamente até três vezes após uma verificação prolongada.
- Não salva a tela de segurança como “sem preço” e preserva todo o cache positivo existente.

## Correção da versão 2.15.1 — pesquisa acelerada

- Guarda durante a sessão do navegador que a Eneba precisa de JavaScript, mesmo quando o service worker é suspenso.
- Evita repetir a leitura direta de até cinco segundos antes de cada consulta renderizada.
- Reduz a leitura direta inicial para no máximo três segundos.
- Reduz o limite da aba técnica de 14 para 8 segundos.
- Detecta quando a página já terminou de montar os cards e encerra antes do timeout.
- Verifica novos resultados a cada 250 ms, em vez de 650 ms.
- Remove da fila os jogos que saíram da área visível antes de começar a pesquisa.
- Dá 20 segundos de prioridade aos jogos da página antes de atualizar acompanhados antigos.
- Em HTTP 429 ou falha temporária, aguarda pelo menos 30 segundos com pequeno intervalo entre cards.
- Mantém uma única aba técnica reutilizável, o cache seguro e todas as proteções contra DLC/edição errada.

## Correção da versão 2.15.0 — consultas progressivas

- Reutiliza uma única aba oculta da Eneba para pesquisas que precisam de renderização.
- A aba técnica não monta painel, ranking nem inicia outra atualização de acompanhados.
- Jogos visíveis têm prioridade sobre atualizações automáticas em segundo plano.
- Reserva as leituras diretas da Eneba em intervalos reais, evitando consultas simultâneas e HTTP 429.
- Reduz a área de pré-carregamento para consultar primeiro o que realmente está próximo da tela.
- Atualiza automaticamente apenas os dois acompanhados mais antigos por abertura.
- A atualização automática começa depois de oito segundos, sem disputar a primeira carga da página.
- A validade automática dos acompanhados passa de 20 para 90 minutos.
- O botão de atualização manual continua atualizando toda a lista.
- Falhas temporárias e timeouts não são guardados como “sem oferta”.
- Em erro temporário, o card aguarda e faz uma nova tentativa automática.
- Reduz o timeout renderizado para 14 segundos e verifica o DOM a cada 650 ms.
- Mantém Central de Oportunidades, Modo Fundador, regiões Global/LATAM e todas as validações de produto.

## Novidade da versão 2.14.0 — Central de Oportunidades

- Cria uma nova aba **Oportunidades** no popup.
- Recomenda **Boa hora para comprar**, **Melhor esperar**, **Continue acompanhando** ou **Revise antes de comprar**.
- Cruza melhor preço, economia entre lojas, queda desde a última atualização, metas, desconto Steam, avaliações e histórico local.
- Destaca meta atingida, queda real e menor preço histórico.
- Explica os motivos da recomendação em linguagem direta.
- Nunca recomenda comprar quando a correspondência está pendente, bloqueada ou marcada para revisão.
- Ignora preços históricos iguais ou inferiores a R$ 1,00 também no mecanismo de decisão.
- Adiciona filtros por Comprar, Queda, Meta, Menor histórico e Revisar.
- Integra a recomendação aos cards e ao gerenciador compartilhado na Steam e na Eneba.
- Adiciona ordenação por **Melhor hora de comprar** no gerenciador.
- Mantém o Modo Fundador ilimitado e a cobrança desativada.

## Novidade da versão 2.13.0 — fundação de planos

- Adiciona uma aba **Plano** com acesso atual, consumo de acompanhamentos e comparação clara entre Gratuito e Pro.
- Mantém esta instalação em **Modo Fundador**, com os recursos atuais e acompanhamentos ilimitados durante os testes.
- Prepara o limite comercial de cinco acompanhamentos no Gratuito sem apagar ou bloquear jogos já salvos.
- Centraliza o estado do plano no background e compartilha a informação com popup, Steam e Eneba.
- Deixa o preço de lançamento planejado visível: R$ 9,90/mês ou R$ 89,90/ano.
- Mantém a cobrança desativada até existir servidor de licenças e confirmação real de pagamento.
- Exclui o estado do plano de backups e importações para impedir ativação por arquivo.
- Preserva a proteção contra DLC/edição errada, preços históricos inválidos, revisões e legibilidade ampliada.

## Novidade da versão 2.12.0 — preparação comercial e proteção de compra

- Adiciona uma camada final de legibilidade carregada por último na Steam e na Eneba.
- O popup, painéis, rankings, cards, campos, botões e textos auxiliares passam a usar tamanhos realmente legíveis.
- A correspondência exige igualdade de jogo-base/DLC/pacote, edição, numeração, remake/remaster e tipo oficial da Steam.
- Ruídos comerciais como `PC`, `Steam Key`, `GLOBAL` e `LATAM` não reduzem uma correspondência exata.
- Uma oferta só participa da escolha da melhor loja quando atinge a confiança mínima e passa pela validação rigorosa.
- O gerenciador mostra se o produto foi confirmado, está seguro, pendente ou bloqueado.
- O botão **Comparação errada** bloqueia imediatamente o preço suspeito da Eneba.
- A URL denunciada permanece bloqueada para não reaparecer na próxima atualização.
- O popup recebe a seção **Revisões**, onde é possível abrir as duas páginas e pesquisar novamente.
- Preços e cards mostram a atualização com linguagem simples, como “agora” ou “há 20 min”.
- Corrige o caso em que um preço ausente podia ser interpretado como R$ 0,00 no gerenciador.
- Remove a chave externa que vinha embutida no código. O histórico externo continua opcional com uma chave própria configurada em **Ajustes**.
- A interface informa que lojas só são abertas após o clique e que links não são modificados silenciosamente.

## Novidade da versão 2.11.0 — jogos acompanhados nas duas lojas

- Adiciona **Acompanhados** como uma lista persistente e compartilhada entre Steam, Eneba e popup.
- Cada jogo usa preferencialmente o AppID da Steam, evitando duplicação por URL ou por oferta da Eneba.
- Os três primeiros acompanhados ficam visíveis no painel lateral; **Ver todos** abre o gerenciador completo.
- O gerenciador mostra capa, preço Steam, preço Eneba estimado, melhor loja, nota da oferta, aprovação, quantidade de avaliações e última mudança de preço.
- Inclui busca e ordenação por ordem salva, menor preço, nota da oferta, quantidade de avaliações e maior queda.
- Permite abrir cada loja, pausar, retomar e remover o acompanhamento.
- A página individual da Steam e os rankings das duas lojas permitem adicionar jogos ao acompanhamento.
- Favoritos antigos são migrados automaticamente para Acompanhados sem perder metas, grupos, tags ou observações.
- A atualização valida novamente o jogo correto e usa o tipo oficial da Steam para impedir jogo-base, DLC e conteúdo adicional de se misturarem.
- A tipografia ampliada da v2.10.0 foi preservada em todos os novos cards e janelas.

## Correção da versão 2.10.1 — DLC e preço histórico inválido

- Jogo-base não aceita mais o preço de DLC, expansão, trilha sonora, pacote ou edição diferente.
- A mesma proteção funciona nos dois sentidos: Steam → Eneba e Eneba → Steam.
- A validação usa título exato, edição, numeração, remake/remaster e o tipo oficial do aplicativo na Steam.
- Vínculos antigos incompatíveis deixam de ser aceitos automaticamente.
- Os caches de pesquisa foram atualizados para descartar correspondências incorretas antigas.
- O histórico ignora preços iguais ou inferiores a R$ 1,00, incluindo zero, grátis e registros inválidos.
- O menor preço, gráfico, tendências e alertas usam somente valores históricos válidos.

## Novidade da versão 2.10.0 — interface legível e gerenciador Steam

- Aumenta a tipografia de toda a extensão na Steam, Eneba, popup e janelas detalhadas.
- Amplia o painel lateral da Steam e os cards do ranking para facilitar a leitura.
- Adiciona **Ver mais** ao ranking da Steam.
- O novo gerenciador mostra capa, nota da oferta, aprovação positiva, quantidade de avaliações e classificação das análises.
- Permite ordenar por nota, aprovação, quantidade de avaliações, economia e desconto Steam.
- As avaliações são carregadas sob demanda pela Steam e mantidas em cache por 24 horas.
- Mantém os filtros, histórico, comparação e comportamento já existentes.

## Novidade da versão 2.9.4 — histórico de preço Steam detalhado

Na página individual de um jogo, o painel agora mostra um gráfico em degraus com escala em reais, datas, valores nos principais patamares e detalhes ao passar o mouse. Também exibe preço atual, menor, maior, economia em reais e percentual, última alteração e filtros de 3 meses, 6 meses, 1 ano ou todo o período. O histórico local funciona automaticamente. Para carregar preços anteriores, configure uma chave da API IsThereAnyDeal em **Ajustes**. O SteamDB continua disponível por link manual, sem scraping automático.

## Novo na versão 2.8.2: lista maior e filtros simplificados

- removidos os filtros por faixa de nota **Excelente**, **Boa** e **Regular** da Steam;
- removido o controle de **nota mínima** para evitar filtros invisíveis ou duplicados;
- mantidos os atalhos **Todos**, **Revisar** e **Favoritos**;
- mantidos os filtros úteis de preço, economia, segurança e loja mais barata;
- painel ampliado de 344 px para 370 px;
- lista de jogos aumentada para ocupar até 55% da altura da tela, mostrando mais capas antes da rolagem.

## Ranking visual dentro dos filtros da Steam

- lista dos jogos comparados com capa;
- ordenação padrão pela maior nota de desconto;
- alternativas por economia %, economia em reais e desconto Steam;
- preços Steam e Eneba, loja vencedora e barra de economia;
- ranking acompanha busca, faixa de preço, economia, segurança e demais filtros;
- clique no jogo para localizá-lo na página e use ↗ para abrir a loja vencedora.

## Novo na versão 2.8.1: capas oficiais da Steam

- O ranking usa prioritariamente a imagem que aparece no card da Steam.
- Cards criados antes do carregamento da imagem são atualizados automaticamente.
- Quando a imagem da página não está disponível, a extensão tenta URLs oficiais do CDN da Steam.
- Uma capa com erro passa para a próxima fonte em vez de desaparecer imediatamente.
- As imagens do ranking são carregadas imediatamente, inclusive dentro da área com rolagem.


## Novo na versão 2.8.0: filtros da Eneba dentro da Steam

A Steam recebe filtros de Revisar, Favoritos, loja mais barata, segurança, preço, desconto e economia. Na v2.8.2, os filtros por faixa de nota foram removidos para aumentar a lista de jogos. As configurações compartilhadas ficam sincronizadas entre os dois sites.


Na página inicial, pesquisa e outras listas da Steam, cada jogo visível recebe um selo compacto com o preço anunciado na Eneba. O selo informa economia, compatibilidade e possíveis riscos. Na página individual do jogo, a consulta passa a acontecer automaticamente.

As consultas usam cache e são feitas somente para cards próximos da tela. Clique no selo para abrir a oferta encontrada na Eneba.

## Mobile

No celular, a extensão usa um botão flutuante **Ofertas**. Ao abrir, o painel aparece em três abas: **Resumo**, **Filtros** e **Ranking**. O ranking detalhado abre em tela cheia e mostra todas as ofertas com capas.

> Requer um navegador móvel compatível com extensões Chromium Manifest V3.

# Comparador Steam × Eneba Pro v2.8.2

## Novo: zoom exclusivo do painel

No painel lateral, use **− 100% +** para ajustar apenas a interface da extensão. A página da Eneba e os cards dos produtos não são ampliados.

Faixas disponíveis: **80%, 90%, 100%, 110%, 125%, 140% e 160%**. O valor escolhido fica salvo. Clique no percentual para restaurar 100%.

Atualização v2.5.1: corrigida a rolagem do ranking e o botão **Ver mais** agora abre todas as ofertas com capas.

Atualização v2.5.0: ranking lateral completo com rolagem pelo mouse e fórmula de nota recalibrada para evitar empates artificiais.

Atualização v2.4.0: ranking lateral uniforme e compacto; o ranking em “Ver mais” inclui capas dos jogos.

Atualização rápida v2.3.2: correção visual do botão "Ver ranking completo" no Radar de oportunidades.

# Comparador Steam × Eneba Pro 2.2

Extensão Manifest V3 para Chrome e Microsoft Edge que compara preços da Steam e da Eneba nos dois sentidos. A versão 2.0 adiciona recuperação de dados, diagnóstico, alertas avançados, análise de risco, tendências e organização completa dos favoritos.

## O que a extensão faz

### Na Eneba

- Identifica os cards reais de produtos Steam.
- Exibe preço da Steam ao lado do preço da Eneba.
- Mostra preço anunciado e preço estimado da Eneba com taxa configurável.
- Calcula a loja mais barata, economia em reais e porcentagem.
- Analisa confiança da correspondência, edição, região e tipo de ativação.
- Gera nota de oferta e nota de risco.
- Mostra tendências de 24 horas e sete dias usando o histórico local.
- Sinaliza mínimos locais de preço.
- Permite revisar e salvar o Steam AppID correto.
- Oferece filtros, pesquisa, ranking e abertura das melhores ofertas.

### Na Steam

- Exibe ofertas compatíveis encontradas na Eneba.
- Mostra a diferença de preço e um link direto para a oferta.
- Mantém uma pesquisa manual como alternativa quando não existe correspondência segura.

### No popup

- Resumo de acompanhados, histórico, vínculos, ignorados e armazenamento.
- Gerenciamento de acompanhados com capa, preços, avaliações, pausa e remoção.
- Gerenciamento individual de vínculos e produtos ignorados.
- Favoritos com grupos, etiquetas, notas e cinco tipos de meta.
- Configuração de taxa, modo de preço, alertas, horário silencioso e aparência dos cards.
- Exportação JSON, CSV, HTML e registros de diagnóstico.
- Importação de backup por mesclagem ou substituição.
- Diagnóstico do funcionamento e dos seletores da Eneba.

## Instalação

1. Extraia o arquivo ZIP.
2. Abra `chrome://extensions` ou `edge://extensions`.
3. Ative **Modo do desenvolvedor**.
4. Clique em **Carregar sem compactação**.
5. Selecione a pasta `comparador-steam-eneba-v2.16.2`.
6. Desative qualquer outra cópia antiga que ainda esteja ativa.
7. Abra novamente Steam e Eneba e pressione `Ctrl + F5`.

## Atualização preservando os acompanhados

1. Na versão antiga, abra o popup e exporte o backup JSON.
2. Extraia a v2.16.2 sobre a pasta usada pela extensão atual ou carregue a nova pasta.
3. Em `chrome://extensions` ou `edge://extensions`, clique em **Recarregar**.
4. Se o navegador criar outro ID e a lista aparecer vazia, importe o backup JSON.

## Atualização da versão 1.0

A versão 2.0 faz migração automática do armazenamento. Favoritos, histórico, vínculos e produtos ignorados são preservados. Ainda assim, é recomendado exportar um backup JSON antes de remover a versão anterior.

Não mantenha duas versões ativas ao mesmo tempo, pois ambas podem inserir etiquetas e executar consultas na mesma página.

## Metas disponíveis em um favorito

- **Melhor loja:** avisa quando o menor preço entre as lojas atinge a meta.
- **Steam:** acompanha apenas o preço da Steam.
- **Eneba:** acompanha o último preço observado na Eneba.
- **Economia:** avisa quando a diferença entre as lojas atinge um valor mínimo.
- **Desconto Steam:** avisa quando o percentual de desconto alcança a meta.

A Eneba é atualizada quando o produto é observado em uma página visitada. A Steam pode ser consultada periodicamente em segundo plano quando existe um Steam AppID salvo.

## Nota de oferta e risco

A nota de oferta considera economia, desconto da Steam, confiança da correspondência e risco. Ela serve para ordenar oportunidades, não como garantia de qualidade ou de disponibilidade.

O risco aumenta quando são detectados elementos como:

- Steam Gift em vez de chave;
- região potencialmente incompatível com o Brasil;
- edição diferente;
- DLC, pacote ou conteúdo diferente do resultado da Steam;
- correspondência ainda não confirmada.

Sempre confirme plataforma, edição, região e preço final antes da compra.

## Backup e restauração

Na aba **Dados** do popup:

- **Exportar JSON:** cria um backup completo e restaurável.
- **Importar JSON:** valida o arquivo antes de aplicar.
- **Mesclar:** preserva os dados existentes.
- **Substituir:** limpa os dados compatíveis e restaura o conteúdo do arquivo.
- **Exportar CSV:** gera uma lista de favoritos.
- **Exportar HTML:** cria um relatório visual que pode ser aberto no navegador.

## Diagnóstico

A extensão mantém um pequeno histórico técnico local. O diagnóstico registra erros de consulta, estado dos seletores da Eneba, migrações e falhas importantes. Ele pode ser visualizado ou exportado pelo popup.

Nenhum diagnóstico é enviado automaticamente para um servidor.

## Privacidade

- Não existe servidor próprio.
- Favoritos, histórico, notas, vínculos e configurações ficam no armazenamento da extensão.
- As consultas de preço são feitas diretamente às páginas e endpoints necessários da Steam e da Eneba.
- Backups só são criados ou importados mediante ação do usuário.

## Limitações

- A taxa da Eneba é estimada e pode não representar o checkout real.
- A Eneba pode alterar o HTML; o monitor de seletores ajuda a identificar esse problema, mas uma atualização pode ser necessária.
- A correspondência automática não substitui a confirmação manual de edição e conteúdo.
- Histórico e mínimos são locais e começam a ser formados depois da instalação.
- Alertas dependem do navegador e do computador estarem disponíveis.
- Vendedores, reputação e taxas exatas do checkout não são fornecidos de forma confiável por este MVP.

## Documentação incluída

- `IDEIAS_50.md`: primeira rodada de 50 ideias.
- `IDEIAS_50_NOVAS.md`: segunda rodada, com mais 50 ideias implementadas.
- `CHANGELOG.md`: alterações por versão.
- `TEST_REPORT.md`: verificações realizadas no pacote.


## Ajuste 2.1.1 — painel ampliado

- Painel lateral com largura de 350 a 410 px em computadores.
- Textos, contadores, campos e botões maiores.
- Filtros de qualidade distribuídos em duas linhas.
- Em telas pequenas, o painel ocupa quase toda a largura sem ficar cortado.
- Painel posicionado no alto à esquerda para facilitar a leitura.


## Versão 2.2.0 — nota clara e painel compacto

- A nota de promoção de 0 a 100 voltou a aparecer no card.
- Excelente = 85–100, baixo risco, correspondência >= 90% e economia mínima de R$ 5.
- Boa = 70–84, baixo risco e correspondência >= 80%.
- Regular = 0–69.
- Revisar não é uma nota: significa risco ou correspondência pendente.
- O painel mede 312 px no modo compacto e pode ser movido para o lado direito.
- Consulte `MELHORIAS_20_PAINEL.md` para ver as 20 mudanças implementadas.


## Radar de Oportunidades 2.3

O painel agora destaca uma campeã, exibe duas concorrentes e abre um ranking completo Top 10. O modo Inteligente avalia nota, economia, confiança, risco e histórico. Também estão disponíveis critérios específicos por nota, economia, percentual, segurança e queda recente. Consulte `MELHORIAS_10_RANKING.md`.
## Regiões usadas na comparação

Na Steam, o preço da Eneba é escolhido somente entre ofertas **GLOBAL** e **LATAM**. Outras regiões e ofertas sem região explícita não entram no cálculo.
