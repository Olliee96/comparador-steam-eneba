# Relatório de validação — v2.11.0

## Resultado

Versão aprovada para empacotamento.

## Jogos acompanhados

- Um jogo salvo com AppID recebe uma identidade estável `steam_app_<id>`.
- O mesmo AppID vindo de uma URL diferente não cria duplicata.
- Um acompanhamento salvo primeiro somente pelo título é migrado ao descobrir o AppID.
- Pausar e retomar preserva o jogo e seus dados.
- Remover apaga somente o acompanhamento selecionado.
- O resumo do popup recebe a quantidade correta de acompanhados.
- Favoritos da versão anterior entram na migração do esquema de dados v4.

## Atualização de dados

- Preço, desconto e capa são atualizados pelos dados oficiais do aplicativo Steam.
- A melhor oferta compatível da Eneba é armazenada com o preço estimado configurado.
- Percentual positivo, contagem de avaliações e resumo da Steam são salvos no card.
- A mudança entre o melhor preço anterior e o atual é calculada.
- Jogos pausados não executam atualização automática.

## Correspondência e histórico

- Jogo-base × DLC continua bloqueado.
- O tipo oficial `dlc` impede o uso de candidato tratado como jogo, mesmo quando o título sozinho é ambíguo.
- O cache Eneba foi atualizado para v8 e separa resultados pelo tipo oficial do produto.
- `0` centavos e `100` centavos continuam fora do histórico.
- `101` centavos continua sendo aceito.

## Interface e integridade

- `tracked-ui.js` e `tracked-ui.css` são carregados antes dos scripts da Steam e da Eneba.
- Há seção fixa com até três acompanhados nos dois painéis.
- O gerenciador possui capa, preços, avaliações, nota, variação, busca, ordenação, pausa e remoção.
- O popup usa os acompanhados e permite atualizar, pausar, abrir e remover.
- `manifest.json` validado na versão `2.11.0`.
- Sintaxe validada em `background.js`, `tracked-ui.js`, `steam.js`, `eneba.js` e `popup.js`.
- Quatorze testes automatizados da v2.11.0 foram aprovados.
