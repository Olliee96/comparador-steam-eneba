# Primeira rodada: 50 ideias para o Comparador Steam × Eneba

> Esta foi a primeira rodada de ideias. Os estados abaixo foram atualizados para refletir a versão 2.0.0. A segunda rodada está em `IDEIAS_50_NOVAS.md`.

Legenda:

- **ESSENCIAL — implementada:** necessária para a comparação ser confiável.
- **FANTÁSTICA — implementada:** transforma a extensão em uma ferramenta de promoções.
- **BOA — próxima fase:** útil, mas não deve aumentar o risco de comparação errada.
- **EXPANSÃO — futura:** depende de novas lojas, integrações ou uma estrutura maior.

## Precisão e segurança

1. **ESSENCIAL — implementada:** identificar exatamente um produto por card da Eneba.
2. **ESSENCIAL — implementada:** usar os atributos reais de título, link, imagem e preço do site.
3. **ESSENCIAL — implementada:** combinar busca rápida e busca detalhada da Steam.
4. **ESSENCIAL — implementada:** mostrar confiança da correspondência.
5. **ESSENCIAL — implementada:** permitir selecionar e salvar manualmente o Steam AppID correto.
6. **ESSENCIAL — implementada:** verificar Standard, Deluxe, Ultimate, Complete, GOTY, coleção, DLC e bundle.
7. **ESSENCIAL — implementada:** identificar Steam Key, Steam Gift e região anunciada.
8. **ESSENCIAL — implementada:** bloquear contas, gift cards e chaves aleatórias da comparação automática.
9. **ESSENCIAL — implementada:** mostrar claramente o preço anunciado da Eneba.
10. **ESSENCIAL — implementada:** calcular um preço final estimado com taxa configurável.
11. **ESSENCIAL — implementada:** mostrar preço original e desconto atual da Steam.
12. **ESSENCIAL — implementada:** separar “não encontrado”, “revisar” e “erro temporário”.

## Caça a promoções

13. **FANTÁSTICA — implementada:** calcular economia em reais.
14. **FANTÁSTICA — implementada:** calcular economia percentual.
15. **FANTÁSTICA — implementada:** ranking das cinco maiores economias da página.
16. **FANTÁSTICA — implementada:** filtros para Eneba mais barata, Steam mais barata, revisar e favoritos.
17. **FANTÁSTICA — implementada:** filtro de boas ofertas com economia mínima configurável.
18. **FANTÁSTICA — implementada:** favoritos diretamente em cada card.
19. **FANTÁSTICA — implementada:** preço-alvo individual por jogo.
20. **FANTÁSTICA — implementada:** alertas periódicos de queda de preço na Steam.
21. **FANTÁSTICA — implementada:** alerta imediato quando uma oferta visitada já atingiu o alvo.
22. **FANTÁSTICA — implementada:** histórico local de Steam e Eneba.
23. **FANTÁSTICA — implementada:** gráfico de evolução de preço por produto.
24. **FANTÁSTICA — implementada:** exportação de backup JSON e favoritos CSV.

## Experiência, produtividade e desempenho

25. **BOA — implementada como recurso complementar:** copiar uma oferta pronta para compartilhar.
26. **BOA — implementada como recurso complementar:** consultar somente cards próximos da tela.
27. **BOA — implementada como recurso complementar:** pausar e retomar a comparação.
28. **BOA — implementada como recurso complementar:** atualizar manualmente preços e buscas.
29. **BOA — implementada como recurso complementar:** painel completo no popup com abas.
30. **BOA — implementada como recurso complementar:** limpar cache, histórico, favoritos e vínculos separadamente.
31. **BOA — próxima fase:** ordenar fisicamente os cards sem interferir no React da Eneba.
32. **BOA — implementada na v2.0:** modo compacto, médio e detalhado para as etiquetas.
33. **BOA — implementada na v2.0:** atalhos de teclado para filtros e revisão.
34. **BOA — implementada na v2.0:** filtro por desconto mínimo da Steam.
35. **BOA — implementada na v2.0:** filtro por faixa de preço.
36. **BOA — implementada na v2.0:** ocultar produtos sem preço disponível.
37. **BOA — implementada na v2.0:** busca dentro dos produtos já comparados.
38. **BOA — implementada na v2.0:** lista central de vínculos para remover individualmente.
39. **BOA — implementada na v2.0:** lista central de produtos ignorados e restauração individual.
40. **BOA — implementada na v2.0:** importar um backup JSON com validação, mesclagem ou substituição.

## Informações adicionais do jogo

41. **EXPANSÃO — futura:** avaliações positivas e quantidade de reviews da Steam.
42. **EXPANSÃO — futura:** compatibilidade com Steam Deck.
43. **EXPANSÃO — futura:** idiomas, legendas e dublagem.
44. **EXPANSÃO — futura:** data de lançamento, gêneros e desenvolvedor.
45. **EXPANSÃO — futura:** cálculo de custo-benefício por preço e avaliação.

## Novas lojas e evolução comercial

46. **EXPANSÃO — futura:** comparação com Nuuvem.
47. **EXPANSÃO — futura:** comparação com GOG e Epic Games Store.
48. **EXPANSÃO — futura:** comparação com Green Man Gaming, Fanatical e Humble.
49. **EXPANSÃO — futura:** sincronização opcional entre computadores.
50. **EXPANSÃO — futura:** painel web próprio com histórico contínuo, contas e alertas em nuvem.

## Decisão de projeto

A versão 2.0 mantém a prioridade em precisão, economia real, histórico, favoritos, recuperação de dados e diagnóstico. Integrações com outras lojas continuam futuras porque cada loja exige uma estratégia própria de identificação, preço, região e autorização. Adicioná-las sem esse cuidado poderia diminuir a confiabilidade conquistada na comparação Steam × Eneba.
