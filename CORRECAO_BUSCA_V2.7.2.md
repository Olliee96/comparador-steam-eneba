# Correção da busca silenciosa — v2.7.2

## Erros encontrados

1. A versão 2.7.1 pesquisava em `/br/store/all?text=...`, mas a busca principal da Eneba usa `/br/search?text=...`.
2. O leitor delimitava um card usando apenas o próximo produto Steam. Se um produto Xbox/PSN aparecesse antes, o preço dele podia ser associado ao jogo Steam anterior.
3. Resultados negativos da versão com erro permaneciam no cache por até 15 minutos.
4. Muitas consultas seguidas podiam aumentar a chance de resposta incompleta.

## Correções

- rota principal `/br/search`;
- fallback `/br/store`;
- card delimitado pelo próximo produto de qualquer plataforma;
- preferência por Steam Key quando a correspondência é equivalente;
- intervalo mínimo entre consultas;
- nova versão do cache;
- erro detalhado quando a busca silenciosa não retorna produtos.
