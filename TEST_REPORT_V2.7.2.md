# Relatório de validação — v2.7.2

## Sintaxe

- `background.js`: aprovado em `node --check`.
- `steam.js`: aprovado em `node --check`.
- `eneba.js`: aprovado em `node --check`.
- `popup.js`: aprovado em `node --check`.
- `manifest.json`: JSON válido e versão 2.7.2.

## Teste do leitor de preços

O leitor corrigido foi executado sobre o HTML salvo da Eneba usado no desenvolvimento.

| Pesquisa | Produto escolhido | Preço lido | Tipo |
|---|---|---:|---|
| Human: Fall Flat | Human: Fall Flat Steam Key GLOBAL | R$ 6,77 | Key |
| Terraria | Terraria Steam Gift GLOBAL | R$ 10,68 | Gift |
| Batman: Arkham Collection | Batman: Arkham Collection Steam Key GLOBAL | R$ 25,10 | Key |
| Wizard of Legend 2 | Wizard of Legend 2 (PC) Steam Key GLOBAL | R$ 3,44 | Key |

Na versão anterior, Batman podia receber R$ 4,61 do produto Xbox seguinte. O novo delimitador encerra o card no próximo produto de qualquer plataforma e retornou R$ 25,10 corretamente.

## Rotas utilizadas

1. `https://www.eneba.com/br/search?text=...&currency=BRL`
2. fallback: `https://www.eneba.com/br/store?text=...&currency=BRL`

## Limitação externa

A Eneba pode alterar o HTML ou solicitar verificação automática. Nessa situação, a extensão exibe o motivo da falha e mantém o link manual, sem inventar preço.
