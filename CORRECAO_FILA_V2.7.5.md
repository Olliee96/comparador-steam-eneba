# Correção da fila — v2.7.5

A v2.7.4 processava o fallback renderizado em uma cadeia totalmente sequencial.
Por isso, somente o primeiro jogo parecia consultar e os demais aguardavam silenciosamente.

## Alterações

- duas abas inativas de consulta podem trabalhar em paralelo;
- cada card recebe o resultado assim que sua própria consulta termina;
- itens aguardando mostram `na fila` e sua posição;
- o modo renderizado é reutilizado por 15 minutos quando a Eneba não entrega preços no HTML direto;
- timeout direto reduzido de 18 para 7 segundos;
- timeout da aba renderizada reduzido de 28 para 20 segundos;
- cache da Eneba atualizado para a versão v5.
