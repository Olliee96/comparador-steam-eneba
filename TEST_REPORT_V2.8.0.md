# Relatório de validação — v2.8.0

## Implementado

- ranking visual dentro do painel de filtros da Steam;
- capa, posição, nome, nota, preços Steam/Eneba, vencedor e economia;
- ordenação por nota, economia %, economia R$ e desconto Steam;
- atualização conforme filtros e novos resultados chegam;
- preservação da posição de rolagem da lista;
- localização do card na página e abertura da loja vencedora;
- captura aprimorada de imagens carregadas de forma atrasada pela Steam;
- filtro de economia mínima aplicado aos resultados concluídos, sem esconder jogos ainda na fila.

## Verificações executadas

- `node --check steam.js`;
- `node --check background.js`;
- `node --check eneba.js`;
- `node --check popup.js`;
- validação JSON do `manifest.json`;
- teste isolado da fórmula e das quatro ordenações;
- teste da preferência por `data-delayed-image` em vez de imagens transparentes;
- teste do filtro de economia mínima;
- verificação de integridade do ZIP e nova validação dos arquivos extraídos.

## Limite do teste

A interface foi validada estruturalmente e os scripts foram testados localmente. A aparência final ainda depende das diferentes estruturas que a Steam pode carregar em cada seção e deve ser confirmada no navegador real.
