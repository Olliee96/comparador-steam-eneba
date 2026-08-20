# Relatório de validação — v2.12.0

## Resultado

Versão aprovada para empacotamento após validação automatizada e checagem de sintaxe.

## Proteção de correspondência

- Jogo-base não aceita preço de DLC.
- Tipo oficial `dlc` não aceita candidato tratado como jogo.
- Uma oferta descrita como DLC nos detalhes ou na URL não pode aparecer como jogo-base.
- Edição padrão não aceita o preço da edição Ultimate.
- Director's Cut não aceita o preço da edição padrão.
- Ruídos comerciais como `PC Steam Key GLOBAL` são removidos sem reduzir uma correspondência exata.
- Uma correspondência estruturalmente válida recebe confiança segura antes de participar da comparação.
- Uma denúncia bloqueia o preço suspeito, limpa a oferta Eneba e cria uma revisão.
- A mesma URL denunciada não pode reaparecer na pesquisa seguinte.
- A reavaliação remove a revisão e executa uma nova pesquisa rigorosa.

## Histórico e preços

- Valores de 0 a R$ 1,00 continuam fora do histórico.
- Valores acima de R$ 1,00 continuam aceitos.
- Preço ausente não é convertido em R$ 0,00 no gerenciador.
- A melhor loja não usa ofertas bloqueadas.

## Segurança e transparência

- Nenhuma chave IsThereAnyDeal é distribuída dentro do pacote.
- Instalações novas começam com o histórico externo desativado até receberem uma chave própria.
- O popup explica a política de abertura de lojas e de futuros links afiliados.
- Relatórios de correspondência entram no backup e usam o esquema de dados v5.

## Interface

- `readability.css` é carregado por último nos dois sites.
- O popup usa tipografia ampliada.
- Steam e Eneba mostram status, atualização e segurança da correspondência.
- O gerenciador compartilhado inclui o botão **Comparação errada**.
- O popup inclui a seção **Revisões**.

## Testes

- Sintaxe validada em `background.js`, `tracked-ui.js`, `steam.js`, `eneba.js` e `popup.js`.
- `manifest.json` validado na versão `2.12.0`.
- Vinte e seis verificações automatizadas da v2.12.0 foram aprovadas.
