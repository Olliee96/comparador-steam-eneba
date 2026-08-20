# Relatório de validação — v2.14.0

## Escopo

Validação da Central de Oportunidades e das recomendações de compra adicionadas ao Comparador Steam × Eneba Pro.

## Motor de decisão

- Identifica a melhor loja usando o modo de preço configurado.
- Calcula economia em reais e percentual.
- Reconhece queda desde a atualização anterior.
- Mantém a última queda relevante por sete dias.
- Verifica cinco tipos de meta: melhor preço, Steam, Eneba, economia e desconto Steam.
- Compara o preço atual com o histórico local.
- Ignora registros iguais ou inferiores a R$ 1,00.
- Considera desconto Steam e avaliações positivas.
- Gera pontuação de oportunidade de 0 a 100.
- Explica a decisão com até três motivos objetivos.

## Recomendações

- **Boa hora para comprar:** meta atingida, menor histórico ou oferta forte.
- **Melhor esperar:** preço atual significativamente acima do menor registrado.
- **Continue acompanhando:** preço seguro, mas sem sinal suficiente.
- **Revise antes de comprar:** correspondência pendente, insegura ou bloqueada.
- Nenhuma correspondência insegura pode gerar recomendação de compra.

## Interface

- Nova aba **Oportunidades** no popup.
- Contadores de compra, queda, meta e menor histórico.
- Filtros por Comprar, Queda, Meta, Menor histórico e Revisar.
- Cards com capa, recomendação, nota, melhor loja, preço, sinais e motivos.
- Ação para abrir a melhor oferta somente após clique.
- Recomendação integrada aos cards compactos e ao gerenciador compartilhado.
- Ordenação por **Melhor hora de comprar**.
- Tipografia nova mantida em tamanho legível.

## Regressões preservadas

- Acompanhados persistentes e Modo Fundador ilimitado.
- Plano e licença fora do backup.
- Proteção contra DLC, pacote, edição e numeração errada.
- Somente regiões Global e LATAM participam das ofertas Eneba.
- Comparações denunciadas continuam bloqueadas.
- URL denunciada não reaparece.
- Preço ausente não vira R$ 0,00.
- Chave IsThereAnyDeal não é incorporada.

## Verificações executadas

- `node --check background.js`
- `node --check tracked-ui.js`
- `node --check steam.js`
- `node --check eneba.js`
- `node --check popup.js`
- `node tests/test_v214.js`
- Validação do manifesto e IDs do popup.
- Balanceamento estrutural do CSS.
- Teste de integridade do ZIP.

## Resultado

Cinquenta e nove verificações automatizadas da v2.14.0 foram aprovadas.
