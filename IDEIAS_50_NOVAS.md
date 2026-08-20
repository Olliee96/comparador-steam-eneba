# Segunda rodada: mais 50 ideias fantásticas para o Comparador Steam × Eneba

Esta lista é adicional às primeiras 50 ideias do arquivo `IDEIAS_50.md`.
Todas as ideias abaixo foram classificadas como **ESSENCIAIS** ou **FANTÁSTICAS** e foram implementadas na versão 2.0.0.

## Confiabilidade, dados e recuperação

1. **ESSENCIAL — implementada:** migração automática dos dados da versão anterior sem apagar favoritos, histórico, vínculos ou configurações.
2. **ESSENCIAL — implementada:** versionamento interno do esquema de dados para permitir futuras atualizações seguras.
3. **ESSENCIAL — implementada:** validação completa do arquivo antes de importar um backup.
4. **FANTÁSTICA — implementada:** restauração por mesclagem, mantendo dados existentes e adicionando os dados do backup.
5. **FANTÁSTICA — implementada:** restauração por substituição, permitindo reconstruir exatamente o estado salvo.
6. **ESSENCIAL — implementada:** rejeição de backups malformados ou com estrutura incompatível.
7. **ESSENCIAL — implementada:** inclusão de versão, esquema e data dentro de cada backup exportado.
8. **FANTÁSTICA — implementada:** estimativa do espaço utilizado pela extensão no armazenamento local.
9. **ESSENCIAL — implementada:** proteção contra conversão acidental de valores ausentes em `R$ 0,00`.
10. **ESSENCIAL — implementada:** saneamento automático de configurações fora dos limites permitidos.

## Diagnóstico e resistência a falhas

11. **ESSENCIAL — implementada:** registro local de eventos técnicos e erros importantes.
12. **FANTÁSTICA — implementada:** exportação dos registros de diagnóstico para análise ou suporte.
13. **ESSENCIAL — implementada:** monitor de saúde dos seletores usados para reconhecer os cards da Eneba.
14. **ESSENCIAL — implementada:** aviso quando o layout da Eneba muda e poucos produtos são reconhecidos.
15. **ESSENCIAL — implementada:** novas tentativas automáticas quando uma consulta da Steam falha temporariamente.
16. **ESSENCIAL — implementada:** espera progressiva entre tentativas para não sobrecarregar a Steam.
17. **ESSENCIAL — implementada:** disjuntor de requisições que pausa consultas após várias falhas consecutivas.
18. **ESSENCIAL — implementada:** invalidação por versão para impedir que caches antigos contaminem uma atualização nova.
19. **FANTÁSTICA — implementada:** indicador de saúde geral diretamente no cabeçalho do popup.
20. **FANTÁSTICA — implementada:** painel de diagnóstico com eventos recentes, estado do esquema e utilização de dados.

## Alertas realmente inteligentes

21. **ESSENCIAL — implementada:** horário silencioso para impedir notificações durante a madrugada.
22. **ESSENCIAL — implementada:** intervalo mínimo configurável entre notificações repetidas.
23. **ESSENCIAL — implementada:** deduplicação por critério, evitando alertar várias vezes pela mesma condição.
24. **FANTÁSTICA — implementada:** preço-alvo considerando automaticamente a loja mais barata.
25. **FANTÁSTICA — implementada:** preço-alvo exclusivo para a Steam.
26. **FANTÁSTICA — implementada:** preço-alvo exclusivo para a Eneba.
27. **FANTÁSTICA — implementada:** alerta por economia mínima em reais entre as duas lojas.
28. **FANTÁSTICA — implementada:** alerta quando o desconto percentual da Steam atinge o valor desejado.
29. **FANTÁSTICA — implementada:** identificação no alerta da loja e do critério que dispararam a notificação.
30. **ESSENCIAL — implementada:** prevenção de alertas falsos quando um preço não está disponível.

## Organização avançada dos jogos

31. **FANTÁSTICA — implementada:** grupos personalizados de favoritos, como “Comprar agora”, “Coop” ou “Presentes”.
32. **FANTÁSTICA — implementada:** múltiplas etiquetas por favorito.
33. **FANTÁSTICA — implementada:** notas pessoais em cada jogo acompanhado.
34. **FANTÁSTICA — implementada:** pesquisa de favoritos por título, grupo, etiqueta ou nota.
35. **FANTÁSTICA — implementada:** painel central para remover um vínculo Eneba → Steam individualmente.
36. **FANTÁSTICA — implementada:** painel central para reativar um produto ignorado individualmente.

## Inteligência de oferta e risco

37. **FANTÁSTICA — implementada:** nota de oferta de 0 a 100 combinando economia, desconto, confiança e risco.
38. **ESSENCIAL — implementada:** nota de risco considerando Gift, região, edição e incompatibilidades.
39. **FANTÁSTICA — implementada:** filtro que mostra somente ofertas consideradas seguras.
40. **FANTÁSTICA — implementada:** opção para ocultar automaticamente produtos de risco elevado.
41. **FANTÁSTICA — implementada:** indicação de quanto tempo passou desde a última atualização do preço.
42. **FANTÁSTICA — implementada:** sinalização quando a Steam está no menor preço registrado localmente.
43. **FANTÁSTICA — implementada:** sinalização quando a Eneba está no menor preço registrado localmente.
44. **FANTÁSTICA — implementada:** tendência de preço da Steam nas últimas 24 horas e nos últimos sete dias.
45. **FANTÁSTICA — implementada:** tendência de preço da Eneba nas últimas 24 horas e nos últimos sete dias.
46. **ESSENCIAL — implementada:** exibição simultânea do preço anunciado e do preço estimado da Eneba.

## Produtividade e visão geral

47. **FANTÁSTICA — implementada:** ranking das melhores oportunidades usando a nota completa, não apenas a diferença de preço.
48. **FANTÁSTICA — implementada:** botão para abrir de uma vez as melhores ofertas do ranking.
49. **FANTÁSTICA — implementada:** telemetria local da sessão com comparações, erros, tempo decorrido e progresso.
50. **FANTÁSTICA — implementada:** relatório HTML exportável com resumo, favoritos, preços e configurações.

## Resultado

A versão 2.0.0 implementa **50 de 50** ideias desta segunda rodada. Somadas às primeiras 50 ideias, o projeto agora possui uma visão documentada de 100 melhorias, sem depender de servidor próprio e mantendo os dados do usuário localmente.
