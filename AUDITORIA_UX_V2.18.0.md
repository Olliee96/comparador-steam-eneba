# v2.18.0 — Polimento visual (tokens, transições, pill único)

## O que mudou
- **Tokens de cor únicos** (`:root` em `styles.css` e `eneba.css`, mesma paleta nos dois): verde de bom preço, âmbar de atenção, azul da Steam, laranja da Eneba. Aplicados nos elementos novos da v2.17.0 (confiança, desconto, alerta de risco, selo de nota) e nos selos de loja (STEAM/ENEBA) dos dois cards.
- **Rótulo "ENEBA" no card da Steam** deixou de ser texto solto e virou selo colorido (mesmo tratamento visual que a Eneba já usava para "STEAM"/"ENEBA" do lado dela) — os dois lados agora têm a mesma linguagem visual de "etiqueta de loja".
- **Componente `.sxe-pill` compartilhado**: base única de padding/raio/peso de fonte reaproveitada nos selos de loja e na nota (score-pill) dos dois cards, em vez de cada um ter seu próprio conjunto de valores.
- **Transições suaves**: mudança de estado do card (carregando → preço encontrado) agora anima cor de fundo/borda em vez de trocar seco.
- **Pulso no carregamento**: estado "aguardando" pisca suavemente (opacidade) nos dois cards, dando feedback de que a extensão está trabalhando.

## O que NÃO entrou nesta rodada (ficou de fora por escopo/risco)
- **Tema claro**: pediria um controle de alternância na UI, uma preferência salva e reescrita de boa parte das cores fixas — proposto como próximo passo separado, não incluído aqui.
- Migração completa de **todas** as cores do arquivo para tokens (só os elementos tocados nesta e na rodada anterior foram migrados; o resto do arquivo ainda usa valores fixos).

## Versão
2.17.0 → **2.18.0** (manifest.json + textos de marca no painel/rodapé/exportação).
