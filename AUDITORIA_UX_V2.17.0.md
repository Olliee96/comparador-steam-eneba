# v2.17.0 — Implementação da auditoria de UX (card + painel esquerdo)

Baseado no relatório `AUDITORIA_VISUAL_UX.md`. Resumo do que mudou no código:

## Card na Steam (`.sxe-eneba-price-badge`, `steam.js` + `styles.css`)
- Agora mostra, além do preço: **selo de desconto** (ex: "-27%") quando há economia real, e um **indicador de confiança** (✓ bom match / ⚠ revisar) sempre visível — antes esse dado só existia escondido no tooltip.
- Layout reorganizado em 3 linhas (rótulo+confiança+favoritar / preço+desconto / detalhe), sem aumentar demais o espaço ocupado no card.
- Larguras mínimas em telas estreitas e no modo lista (`tab_row_item`/`search_result_row`) ajustadas para caber os novos elementos sem cortar texto.

## Card na Eneba (`.sxe-steam-badge`, `eneba.js` + `eneba.css`)
- Modo compacto (padrão) reduzido de 5 blocos sempre visíveis para 2: **preço comparado** e **economia + nota + alerta de risco** (quando houver). Título do jogo e resumo de segurança/tipo/região foram movidos para dentro do "Mais", que já existia mas ficava esvaziado.
- Corrigido bug real encontrado na auditoria: o HTML usava a classe `sxe-essential-summary`, mas o CSS só estilizava `sxe-essential-tags` — esse bloco renderizava sem nenhum estilo. Agora há CSS dedicado para `sxe-essential-summary`.
- Linha de ações agora se adapta ao número de botões (2 ou 3) em vez de usar sempre a grade de 5 colunas antiga.
- Piso de fonte da nota (`sxe-score-pill small`) subiu de 5.5px para 7px.

## Painel esquerdo (`#sxe-filter-panel` / `#sxe-steam-filter-panel`)
- Harmonizada a largura efetiva final entre os dois painéis (Eneba passou a 400px, mais perto dos ~430px da Steam) e unificado o raio de borda em 16px nos dois.
- **Atenção para próxima limpeza:** `eneba.css` ainda tem a mesma regra `#sxe-filter-panel { ... }` declarada várias vezes ao longo do histórico de versões (dívida técnica confirmada na auditoria). Não reescrevi tudo isso agora para não arriscar quebrar comportamento responsivo já testado — a harmonização acima foi feita por uma regra final que vence a cascata. Vale uma refatoração dedicada depois, consolidando tudo em um único bloco.

## Versão
`manifest.json`, textos de marca no painel/rodapé e exportação de dados atualizados de 2.16.2 → **2.17.0**.
