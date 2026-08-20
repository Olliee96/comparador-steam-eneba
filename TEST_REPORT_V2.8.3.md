# Relatório de validação — v2.8.3

## Objetivo

Garantir que a comparação Steam → Eneba utilize somente ofertas das regiões **GLOBAL** e **LATAM**.

## Validações realizadas

- Sintaxe de `background.js`, `steam.js`, `eneba.js` e `popup.js` verificada com `node --check`.
- `manifest.json` validado como JSON.
- Cache da Eneba alterado de `v5` para `v6`, impedindo o uso de resultados antigos de outras regiões.
- Teste unitário com candidatos Global, LATAM, Brasil, Europa e sem região.
- Confirmado que somente Global e LATAM permaneceram na lista de candidatos.
- Confirmado que uma oferta Brasil mais barata não substitui uma oferta Global ou LATAM.
- Confirmado que `Worldwide` é interpretado como Global.
- Confirmado que `Latin America` e `América Latina` são interpretados como LATAM.
- Teste do parser com HTML real salvo da Eneba: **Human: Fall Flat Steam Key GLOBAL**, preço **R$ 6,77**, foi reconhecido como GLOBAL.
- Integridade do ZIP verificada com `unzip -t`.

## Comportamento esperado

- Ofertas Global e LATAM aparecem normalmente na Steam.
- Brasil, Argentina, Europa, Turquia, EUA, ROW e região não informada são descartados.
- Caso não exista Global ou LATAM, o resultado informa que nenhuma oferta dessas regiões foi encontrada.
