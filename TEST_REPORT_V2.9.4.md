# Relatório de validação — v2.9.4

## Alterações validadas

- gráfico em degraus com preços em centavos convertidos para reais;
- escala vertical arredondada e datas no eixo horizontal;
- etiquetas permanentes nos preços mais importantes;
- detalhes de preço e data em todos os pontos;
- filtros de 3 meses, 6 meses, 1 ano e todo o histórico;
- cálculo de menor preço, maior preço, economia em reais e percentual;
- resumo da última alteração de preço;
- tratamento de histórico com preço constante e poucos registros.

## Verificações executadas

- manifesto JSON válido;
- sintaxe de `background.js`, `steam.js`, `eneba.js` e `popup.js` validada;
- gráfico simulado com oito mudanças de preço;
- filtro de período simulado;
- cálculo de economia validado com R$ 220,00 para R$ 55,00: R$ 165,00 e 75%;
- saída SVG verificada contra `NaN`, `Infinity` e valores indefinidos;
- histórico de preço constante validado;
- conteúdo e integridade do ZIP verificados.

## Observação

A aparência final deve ser confirmada no Chrome ou Edge após carregar a pasta sem compactação. O painel possui rolagem própria para acomodar o gráfico detalhado sem ultrapassar a altura da tela.
