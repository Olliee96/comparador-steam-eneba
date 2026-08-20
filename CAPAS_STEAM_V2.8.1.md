# Capas oficiais da Steam — v2.8.1

O ranking visual agora usa somente fontes associadas à Steam.

## Ordem das fontes

1. Imagem real encontrada no card atual da Steam.
2. Imagem já capturada anteriormente no mesmo card.
3. Cápsula oficial pelo CDN `cdn.akamai.steamstatic.com`.
4. Cápsula oficial pelo CDN compartilhado da Steam.
5. CDN Fastly da Steam.
6. Imagem `header.jpg` oficial como último fallback.

Placeholders, imagens transparentes, logos, avatares e ícones são ignorados. Se uma URL falhar, a próxima é tentada automaticamente.
