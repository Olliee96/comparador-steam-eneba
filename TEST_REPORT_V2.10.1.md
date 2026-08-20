# Relatório de validação — v2.10.1

## Resultado

Versão aprovada para empacotamento.

## Correspondência de produtos

- `Cyberpunk 2077` × `Cyberpunk 2077 Phantom Liberty`: bloqueado como conteúdo adicional.
- DLC × jogo-base: bloqueado por tipo incompatível.
- jogo-base × AppID oficialmente classificado como DLC pela Steam: bloqueado.
- `Hogwarts Legacy` × `Hogwarts Legacy Deluxe Edition`: bloqueado por edição diferente.
- `ARK: Survival Ascended` × o mesmo título com sufixos Steam Key/Global: aceito.
- DLC × a mesma DLC: aceito.
- Busca Steam → Eneba: candidato DLC removido antes de escolher preço.
- Busca Eneba → Steam: candidato Steam do tipo DLC recebe nota zero e não é selecionado.
- Vínculo salvo passa pela mesma validação antes de ser usado.

## Histórico de preços

- `0` centavos: ignorado.
- `100` centavos (R$ 1,00): ignorado.
- `101` centavos (R$ 1,01): aceito.
- Menor preço histórico calculado somente com valores acima de R$ 1,00.
- Registros antigos inválidos são convertidos para valor ausente ao serem lidos.
- Gráfico Steam, gráfico Eneba, tendências e alertas não usam preço zero.

## Integridade

- `manifest.json` validado na versão `2.10.1`.
- Sintaxe validada em `background.js`, `steam.js`, `eneba.js` e `popup.js`.
- Caches Steam e Eneba receberam novas versões para invalidar resultados anteriores.
