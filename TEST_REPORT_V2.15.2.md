# Relatório de validação — v2.15.2

Data: 24/07/2026

## Resultado

- Testes automatizados da extensão: aprovados.
- Sintaxe de `background.js`, `eneba.js`, `steam.js` e `popup.js`: válida.
- `manifest.json`: JSON válido e versão `2.15.2`.

## Casos validados

- A frase “Executando verificação de segurança da Cloudflare” é classificada como falha temporária.
- A página técnica reconhece textos em português como “serviço de segurança”, “proteção contra bots” e “não é um bot”.
- Páginas normais continuam com espera curta de 6,5 segundos.
- Somente a verificação de segurança pode aguardar até 45 segundos.
- Depois de uma verificação prolongada, a fila entra em espera de 30 segundos.
- Os outros jogos recebem o estado temporário sem repetir a espera longa um por um.
- O card da Steam mostra “verificando” durante essa condição.
- A tentativa automática pode ocorrer até três vezes.
- Resultado temporário não é gravado como ausência de oferta.
- Cache positivo, correspondência de jogo-base/DLC e filtros Global/LATAM continuam ativos.
