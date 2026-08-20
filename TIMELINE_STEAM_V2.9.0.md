# Linha do tempo do preço Steam — v2.9.0

## Objetivo

Mostrar na página individual de cada jogo da Steam se o preço atual realmente caiu em relação aos preços registrados anteriormente.

## Fontes usadas

1. **Histórico local da extensão** — registra o preço visto no navegador e cria uma linha do tempo própria.
2. **IsThereAnyDeal API (opcional)** — carrega mudanças anteriores de preço da loja Steam para o Brasil quando uma chave de API é configurada.
3. **SteamDB manual** — o painel possui um link direto para o histórico do mesmo AppID. A extensão não automatiza a coleta do SteamDB porque o site não oferece API pública e proíbe scraping automático.

## Informações exibidas

- preço atual;
- menor preço anterior registrado;
- preço anterior diferente do atual;
- data do preço anterior;
- gráfico de evolução;
- indicação: novo menor preço, igual ao menor histórico, realmente baixou, já esteve mais barato ou dados insuficientes.

## Configuração do histórico anterior

Abra o popup da extensão em **Ajustes** e configure:

- Histórico externo: Ativado;
- Período: 3 meses a 10 anos;
- Chave da API IsThereAnyDeal.

A chave fica no armazenamento local do navegador e não é incluída no backup JSON da extensão.

## Cache

O histórico externo fica armazenado por 24 horas. O botão de atualização no painel ignora esse cache.
