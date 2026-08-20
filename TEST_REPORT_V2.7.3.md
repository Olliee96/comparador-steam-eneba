# Relatório de validação — v2.7.3

## Causa confirmada

A v2.7.2 podia receber uma página HTML válida da Eneba sem os cards/preços, pois eles são renderizados posteriormente por JavaScript. O leitor interpretava isso como “sem preço”. Os testes anteriores também usavam uma página genérica de promoções, não uma pesquisa real.

## Correções

- rota principal: `/br/store/all?currency=BRL&text=...`;
- cache Eneba alterado de v3 para v4;
- leitura HTTP direta mantida como primeira tentativa;
- fallback em aba inativa quando o HTML não contém cards;
- aba registrada antes da navegação para evitar perda da resposta;
- fechamento automático após resultado ou timeout;
- fila única para evitar várias abas simultâneas;
- parser DOM ampliado para `title`, `aria-label`, imagem e slug;
- parser de preço aceita símbolo e número separados.

## Validações executadas

- `node --check background.js`;
- `node --check eneba.js`;
- `node --check steam.js`;
- `node --check popup.js`;
- validação JSON do manifesto;
- simulação do fluxo completo: fetch sem cards → aba inativa → `ENEBA_RESULTS` → preço R$ 6,77 → fechamento;
- parser local validado nos HTMLs salvos para Human Fall Flat, Terraria, Batman Arkham Collection e Wizard of Legend 2;
- teste de integridade do ZIP;
- reextração do ZIP e nova validação de sintaxe dos arquivos empacotados.

## Limitação do teste

A sessão não executou a extensão instalada em um Chrome/Edge real contra a Eneba ao vivo. A lógica de fallback foi simulada e os parsers foram testados com HTMLs salvos.
