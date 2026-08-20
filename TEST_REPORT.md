# Relatório de validação — v2.7.1

## Verificações realizadas

- `manifest.json` lido e validado como JSON.
- Versão confirmada: `2.7.1`.
- O script da Steam agora é carregado em `https://store.steampowered.com/*`.
- Sintaxe validada com `node --check` em `background.js`, `eneba.js`, `popup.js` e `steam.js`.
- Ícones e arquivos declarados no manifesto presentes.

## Teste com o HTML da Steam enviado

- Links de jogos encontrados: **172**.
- Steam AppIDs únicos: **141**.
- Elementos com `data-ds-appid`: **178**.
- Títulos em `.tab_item_title`: **50**.
- Títulos em `.app_name`: **6**.
- Blocos com `data-price-final`: **132**.
- Elementos `.discount_final_price`: **156**.

O scanner também possui fallback por imagem, texto curto do card, URL e consulta pelo Steam AppID.

## Limite do teste

A consulta real da Eneba depende do navegador, da rede e do HTML carregado no momento. Neste ambiente foi possível validar estrutura, sintaxe, manifesto e empacotamento, mas não concluir uma compra nem confirmar taxas do checkout.
