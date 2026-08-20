# Relatório de validação — v2.8.2

## Alterações verificadas

- filtros Excelente, Boa e Regular removidos do HTML do painel da Steam;
- controle Nota mínima removido;
- atalhos Todos, Revisar e Favoritos preservados;
- filtros por loja, segurança, preço, desconto e economia preservados;
- filtros antigos de faixa de nota não são mais aceitos pela Steam e voltam para Todos;
- painel desktop ampliado para 370 px;
- lista ampliada para 300–540 px, usando cerca de 55% da altura da tela;
- área mobile ampliada respeitando a altura disponível.

## Validações executadas

- `node --check steam.js`;
- `node --check background.js`;
- `node --check popup.js`;
- `node --check eneba.js`;
- validação JSON do `manifest.json`;
- confirmação de ausência dos botões Excelente, Boa e Regular;
- confirmação de ausência do controle Nota mínima;
- confirmação da versão 2.8.2.

A aparência final deve ser confirmada em uma página real da Steam, pois os cards e imagens são carregados dinamicamente pelo site.
