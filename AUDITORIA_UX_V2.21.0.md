# v2.21.0 — Performance, confiabilidade e acessibilidade

## Performance
- `applyCurrentFilter` (Eneba) e `applySteamFilters` (Steam) agora são agrupados numa janela de ~120ms em vez de recalcular a página inteira a cada preço que chega. Nenhum dos ~35 pontos que já chamavam essas funções precisou mudar.
- Varreduras e novas consultas de preço pausam quando a aba está em segundo plano (Page Visibility API) e retomam ao voltar. Os alertas de queda de preço continuam funcionando normalmente, pois rodam via `chrome.alarms` no service worker, independente da aba estar visível.

## Confiabilidade
- **Correção de uma informação que dei errada antes:** eu tinha dito que não existia um aviso de "layout mudou / poucos produtos reconhecidos". Na verdade existe — só que como um log silencioso de diagnóstico (`eneba_selector_health`), nunca mostrado ao usuário. Agora ele também aparece como um banner visível no painel (Steam e Eneba), com uma heurística que evita alarme falso: só dispara se a extensão já tinha reconhecido jogos antes na mesma sessão e de repente para de reconhecer.
- Erros síncronos (antes só Promises rejeitadas eram capturadas) agora também alimentam o mesmo canal de diagnóstico (`LOG_DIAGNOSTIC`) que já existia no background.js.

## Acessibilidade
- `aria-label` do card da Steam era escrito uma única vez na criação e nunca mais atualizado — corrigido, agora acompanha preço/estado atual.
- Ícone de confiança (✓/⚠) ganhou `aria-label` real, não só `title`.
- Ícone de alerta duplicado no card da Eneba marcado como `aria-hidden` (o texto completo já existe em "Mais").
- Animações novas respeitam `prefers-reduced-motion: reduce`.
- **Nova região `aria-live`** nos dois painéis: leitor de tela recebe um resumo de progresso ("42 jogos detectados, 30 comparados, nota média 71") a cada atualização relevante — limitado a no máximo 1 anúncio a cada 4s para não virar spam de leitura.
- **Auditoria de contraste sistemática**: medi (fórmula WCAG) todas as cores de texto secundário usadas nos dois arquivos CSS. A maioria já estava excelente (7:1 a 13:1). Uma cor (`#64748b`, usada em ~18 lugares como texto — separador de preços, dicas, indicadores "igual" no ranking) media 4:1, abaixo do mínimo de 4,5:1 para texto normal. Troquei por `#7f8dab` (5,8:1) em todas as ocorrências como texto, mantendo intacto o único uso dela como cor de fundo decorativa.

## Versão
2.20.0 → **2.21.0**.
