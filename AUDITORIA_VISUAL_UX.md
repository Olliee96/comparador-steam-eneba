# Auditoria de UX/Visual — Comparador Steam × Eneba (v2.16.2)

Baseado no código real da extensão (`steam.js`, `eneba.js`, `styles.css`, `eneba.css`, `popup.*`, `tracked-ui.*`). Foco: painel do canto esquerdo, card/badge em cada loja, e visual geral.

---

## 1. Painel do canto esquerdo (preço/filtros)

| | **Steam** `#sxe-steam-filter-panel` | **Eneba** `#sxe-filter-panel` |
|---|---|---|
| Posição | `top:78px; left:14px` | `bottom:14px; left:14px` |
| Largura | 370px (fixa) | **redefinida 3 vezes**: 270px → 286px → outro valor em bloco posterior |
| Conteúdo | logo, busca, grid de qualidade, filtro ativo, ranking, ajustes avançados | logo, resumo (detectados/consultados/fila/erros), zoom próprio, busca, favoritos, grid de qualidade, ajustes avançados |
| Fonte | 8–15px | **5.5px–12px** (chips e breakdown chegam a 5.5px) |

**Problemas encontrados:**
1. **`#sxe-filter-panel` é declarado como bloco-base 4 vezes** no `eneba.css` (linhas ~120, ~531, ~758, ~949), cada uma sobrescrevendo largura/raio/fundo da anterior. Isso é dívida técnica clássica de "patch em cima de patch" — funciona por cascata, mas qualquer alteração futura corre risco de já ter sido parcialmente sobrescrita mais abaixo no arquivo, e o comportamento real só se descobre lendo o arquivo inteiro.
2. Os dois painéis não compartilham os mesmos *design tokens* (cor de destaque, raio de borda, espaçamento). O da Steam usa `border-radius:16px`, o da Eneba varia entre `13px`/`15px` conforme o bloco que "ganha" na cascata.
3. Textos de apoio (`small`, `em`, chips) em **5.5–8px** ficam abaixo do mínimo confortável de leitura (recomendação usual: 10–11px como piso).
4. A Eneba tem um recurso que a Steam não tem (zoom exclusivo do painel) e a Steam tem recursos que a Eneba não tem no mesmo nível de destaque (ranking por score). Não há paridade clara de funcionalidades entre os dois painéis, o que confunde quem usa nas duas lojas.

---

## 2. Card/badge dentro da listagem de jogos

Aqui está a origem do que você notou: **assimetria real de informação entre as duas lojas.**

### Steam → badge que mostra o preço da Eneba (`.sxe-eneba-price-badge`)
Conteúdo atual, sempre: rótulo "ENEBA" + preço (ou "consultar") + uma linha pequena ("preço alternativo") + uma estrelinha de 18px para favoritar.

**Faltando, em comparação com o que a Eneba mostra do lado dela:**
- % de desconto / economia em R$
- Nota de confiabilidade da promoção (a Eneba tem "nota 0–100"; a Steam não tem nada equivalente)
- Selo de confiança do match (produto certo vs. precisa revisar)
- Ação rápida além de "abrir a loja" (a Eneba tem favoritar, histórico, copiar oferta, ignorar)

Resultado: o usuário que navega na Steam vê bem menos contexto do que quem navega na Eneba antes de decidir clicar.

### Eneba → badge que mostra o preço da Steam (`.sxe-steam-badge` / `sxe-price-compare`)
Mesmo no modo "compacto" (que já é o padrão), o card sempre exibe empilhado:
1. Linha de preço comparado (Steam × Eneba)
2. Linha de economia/vencedor
3. Título do jogo + selo de nota (0–100)
4. Resumo de segurança (produto correto/revisar + tipo de ativação + região)
5. Linha de 3 botões (trocar/revisar, favoritar, "Mais")

Isso é **5 blocos visuais sempre visíveis por card**, com fontes chegando a 6.5–9.5px. Em uma grade com dezenas de jogos na tela, isso pesa bastante — é o "muita informação" que você sentiu. A extensão já tem um modo expandido (`.sxe-card-more`, acionado pelo botão "Mais") pensado exatamente para guardar detalhe extra, mas o modo "compacto" ainda não é compacto o suficiente: ele mostra quase tudo de cara.

---

## 3. Proposta de melhoria

### 3.1 Equilibrar os dois cards (prioridade alta)
- **Steam (hoje pobre):** manter 1 badge, mas com 2 linhas úteis: preço + **selo de economia** (ex: "-32% vs Steam") e um indicador simples de confiança (✓/⚠). Favoritar continua com 1 clique, sem precisar abrir a Eneba.
- **Eneba (hoje denso):** reduzir o modo "compacto" para **2 elementos fixos** — preço comparado + selo de economia/nota — e mover segurança, tipo de ativação, região e os botões extras para dentro do "Mais" que já existe. O botão "Mais" passa a carregar o peso informacional, o card fechado fica limpo.

Isso cria **paridade visual real**: os dois cards, fechados, mostram a mesma quantidade de informação (preço + economia + confiança), e ambos permitem expandir para o detalhe completo.

### 3.2 Painel esquerdo (prioridade média)
- Consolidar as 4 declarações de `#sxe-filter-panel` em **uma única regra** no `eneba.css`, eliminando a cascata de sobrescritas.
- Igualar largura (370px em ambos, ou um valor único combinado) e raio de borda entre os dois painéis.
- Subir o piso de fonte para 10px nos textos de apoio; manter tamanhos menores só em selos numéricos curtos (nota, contador).
- Levar o "ranking por score" da Steam para a Eneba (ou vice-versa com o "zoom do painel"), para que os dois painéis ofereçam o mesmo conjunto de ações.

### 3.3 Visual geral da extensão (prioridade média/baixa, mais estrutural)
- **Tokens de cor/espaçamento únicos**: hoje `styles.css`, `eneba.css`, `popup.css` e `tracked-ui.css` repetem os mesmos gradientes/roxos com pequenas variações. Centralizar em variáveis CSS (`:root { --sxe-accent: ...; --sxe-radius: ...; }`) evita deriva visual entre os arquivos.
- **Piso mínimo de fonte** de 10–11px em qualquer texto informativo (hoje há textos de 5.5–7px que prejudicam legibilidade, principalmente em telas menores).
- **Tamanho de toque mínimo de 24–28px** para todo botão clicável (a estrelinha de favoritar em 18px está abaixo do recomendado).
- **Padronizar estados de cor** (sucesso/verde, atenção/âmbar, erro/vermelho, neutro/roxo) — hoje cada badge define sua própria variação de opacidade/tom, o que faz o "verde de bom preço" na Steam não ser exatamente o mesmo verde da Eneba.

---

## 4. Resumo priorizado

| Prioridade | Ação | Impacto |
|---|---|---|
| 🔴 Alta | Enriquecer card da Steam (economia + confiança) | Corrige a principal queixa: falta de info |
| 🔴 Alta | Enxugar modo compacto do card da Eneba | Corrige a poluição visual |
| 🟠 Média | Unificar painel esquerdo (largura, fontes, paridade de recursos) | Consistência entre lojas |
| 🟠 Média | Consolidar CSS duplicado (`#sxe-filter-panel` 4x) | Reduz risco de bug visual futuro |
| 🟡 Baixa | Tokens de cor/espaçamento centralizados | Manutenção a longo prazo |

Posso implementar essas mudanças diretamente no código (CSS + JS) — quer que eu comece pelos dois cards (prioridade alta) ou prefere ver antes um protótipo visual das duas versões (antes/depois)?
