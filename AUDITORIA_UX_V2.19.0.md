# v2.19.0 — Destaque das melhores ofertas na página (sem reordenar)

## O que mudou
- As **3 melhores ofertas visíveis na página** (nota excelente/boa, por score) agora ganham um selo "Nº1/2/3 da página" no canto esquerdo do card + um contorno dourado sutil — nos dois lados (Steam e Eneba).
- **Nenhum card é movido no DOM.** A ideia original do backlog (`IDEIAS_50.md`, item 31) era reordenar fisicamente os cards, mas isso arrisca conflitar com o React da Eneba. Esta versão só adiciona uma marcação visual, sem tocar na ordem real dos elementos — zero risco de quebrar a página.
- **Custo de performance: zero passagens extras.** A função reaproveita o array `metrics` que `applyCurrentFilter`/`applySteamFilters` já calculam a cada atualização — não há nenhuma nova varredura da página nem nova consulta de rede.

## Escopo desta rodada
Conforme combinado, esta versão continua limitada a Steam + Eneba (sem novas lojas) e construída em cima do que já existia (reaproveita a mesma nota 0–100 e o mesmo `applyCurrentFilter`/`applySteamFilters` que já existiam).

## Versão
2.18.0 → **2.19.0**.
