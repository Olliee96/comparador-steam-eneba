# Regiões permitidas — v2.8.3

A comparação de preços Steam → Eneba agora aceita somente ofertas explicitamente identificadas como:

- **GLOBAL**
- **LATAM**

Ofertas Brasil, Argentina, Europa, Turquia, EUA, ROW, região não informada ou qualquer outra região são descartadas antes da escolha do preço. Elas não entram no ranking, na nota, na economia ou no selo exibido na Steam.

## Regras

1. A região é lida do título, URL, metadados e texto do card da Eneba.
2. `Worldwide` também é normalizado como `GLOBAL`.
3. `Latin America` e `América Latina` são normalizados como `LATAM`.
4. Se não houver oferta Global ou LATAM, a extensão informa que nenhuma oferta dessas regiões foi encontrada.
5. O cache da Eneba foi atualizado para impedir o reaproveitamento de preços de outras regiões encontrados por versões anteriores.
