# Relatório de testes — v2.15.1

Data: 24/07/2026

## Resultado

- Testes automatizados da extensão: aprovados.
- Sintaxe de `background.js`, `steam.js`, `eneba.js`, `tracked-ui.js` e `popup.js`: aprovada.
- `manifest.json`: válido e identificado como 2.15.1.
- ZIP: deve conter a pasta raiz `comparador-steam-eneba-v2.15.1`.

## Regressões verificadas

- Jogo-base não aceita DLC, expansão, trilha sonora ou edição incompatível.
- Histórico ignora preços iguais ou inferiores a R$ 1,00.
- HTTP 429, timeout, CAPTCHA e falhas temporárias não viram cache de “sem oferta”.
- Acompanhados continuam limitados a dois itens por atualização automática.
- Modo Fundador, oportunidades, avaliações, capas e gerenciador permanecem ativos.
- Apenas uma aba técnica da Eneba é reutilizada.

## Desempenho

- Leitura direta: 5s → 3s.
- Espera máxima do worker renderizado: 12s → 6,5s.
- Intervalo de verificação do worker: 650ms → 250ms.
- Timeout externo da aba técnica: 14s → 8s.
- Atualização automática de acompanhados: 8s → 20s, priorizando os jogos visíveis.
- Modelo de pior caso sem resultados para cinco jogos: aproximadamente 65s → 36s, redução de cerca de 45%.

Resultados positivos podem finalizar antes desses limites assim que o primeiro
card compatível aparece. Resultados já armazenados em cache continuam imediatos.
