# Relatório de validação — v2.8.1

## Objetivo

Garantir que o ranking da Steam use capas oficiais da própria Steam e não fique sem imagem quando os cards carregarem de forma tardia.

## Verificações realizadas

- `steam.js`, `background.js`, `eneba.js` e `popup.js`: sintaxe validada com `node --check`.
- `manifest.json`: JSON válido e versão `2.8.1`.
- Placeholders, `trans.gif`, logos, avatares, ícones, pixels e imagens transparentes são ignorados.
- O ranking tenta novamente outra URL oficial quando uma imagem falha.
- A imagem é atualizada a partir do card atual antes de cada renderização do ranking.
- As capas usam carregamento imediato (`loading="eager"`).

## Teste com o HTML da Steam fornecido

Foram identificados 141 AppIDs únicos no HTML salvo. Em 71 cards, a imagem oficial já estava disponível diretamente nos atributos do card. Nos demais, a extensão utiliza o AppID para tentar as capas oficiais de fallback da Steam.

Exemplos reconhecidos:

- AppID 1272160 — `capsule_231x87.jpg`
- AppID 3417490 — cápsula oficial com caminho versionado
- AppID 2497930 — cápsula oficial com caminho versionado

## Limitação

A aparência final precisa ser confirmada dentro do navegador real, pois a Steam carrega parte das imagens e cards dinamicamente após o HTML inicial.
