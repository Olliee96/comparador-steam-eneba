# Relatório de validação — v2.9.0

## Verificações executadas

- manifesto JSON válido;
- sintaxe de `background.js`, `steam.js`, `eneba.js` e `popup.js` validada pelo Node.js;
- fluxo de mensagens `GET_ITAD_CONFIG`, `SAVE_ITAD_CONFIG` e `GET_STEAM_TIMELINE` simulado;
- lookup por Steam AppID simulado;
- histórico da Steam via API simulado com três preços;
- cálculo de novo menor preço validado;
- armazenamento local e cache externo validados;
- chave da API confirmada fora do backup exportado;
- integridade do ZIP validada.

## Limitação do teste

Não foi feita uma chamada real autenticada à API IsThereAnyDeal porque nenhuma chave privada foi fornecida. O teste usou respostas compatíveis com o formato documentado oficialmente.

A aparência final precisa ser confirmada no Chrome/Edge com uma página individual da Steam aberta.
