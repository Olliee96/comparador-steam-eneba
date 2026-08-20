# v2.20.0 — Acessibilidade

## Bugs reais corrigidos
- O `aria-label` do card da Steam era escrito **uma única vez**, na criação do badge ("Consultar preço de X na Eneba"), e nunca mais atualizado. Um leitor de tela sempre anunciava essa frase genérica, mesmo depois de o preço já ter sido encontrado. Agora o `aria-label` acompanha o estado atual (preço + detalhe).
- O ícone de confiança (✓/⚠) só tinha `title`, que muitos leitores de tela não anunciam em elementos não focáveis. Agora também tem `aria-label` com o texto completo.
- O ícone de alerta de risco no card da Eneba foi marcado como `aria-hidden="true"`: ele é um atalho visual que duplica o texto completo já disponível em "Mais" (resumo de segurança) — sem isso, o leitor de tela lia o alerta duas vezes.

## Movimento
- As animações novas da v2.18.0 (pulso de carregando, transição de estado) agora respeitam `prefers-reduced-motion: reduce` — quem configurou o sistema para reduzir movimento não vê mais nenhuma dessas animações.

## Versão
2.19.0 → **2.20.0**.
