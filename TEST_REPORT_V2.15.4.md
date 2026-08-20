# Relatório de validação — v2.15.4

Data: 24/07/2026

## Resultado

- `manifest.json`: válido e identificado como `2.15.4`.
- `background.js`, `steam.js`, `eneba.js`, `popup.js` e `tracked-ui.js`: sintaxe JavaScript válida.
- Testes unitários e de regressão: aprovados.
- URL de pesquisa validada exatamente com `/br/search`, `currency=BRL`, `drms[]=steam`, `page=1` e título codificado.
- Fila Steam validada para priorizar a área visível sem remover cards que saem da tela.
- Cache negativo antigo sem filtro Steam validado como inválido; caches temporários continuam não sendo gravados.
- Gerenciador da Eneba validado com pesquisa, capas, nota da oferta, avaliação Steam, contagem de avaliações, preços, desconto e ordenações.
- Proteções anteriores preservadas: Global/LATAM, jogo-base/DLC, edição, histórico acima de R$ 1,00, verificação de segurança e acompanhamentos.

## Comandos executados

```text
node --check background.js
node --check steam.js
node --check eneba.js
node --check popup.js
node --check tracked-ui.js
node tests/test_v2154.js
```

Resultado final:

```text
Testes da v2.15.4 aprovados.
```
