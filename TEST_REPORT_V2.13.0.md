# Relatório de validação — v2.13.0

## Escopo

Validação da fundação comercial adicionada ao Comparador Steam × Eneba Pro, preservando os recursos e as correções da versão 2.12.0.

## Plano e acesso

- A instalação é migrada para o **Modo Fundador** ativo.
- O Modo Fundador mantém acompanhamentos ilimitados e os recursos atuais.
- O plano Gratuito está preparado com limite de cinco novos acompanhamentos.
- Jogos existentes não são removidos ao trocar de plano.
- Atualizar um jogo já acompanhado não consome uma nova vaga.
- Ao atingir o limite Gratuito, uma tentativa de adicionar o sexto jogo retorna `PLAN_LIMIT_REACHED`.
- O estado do plano é compartilhado com popup, Steam e Eneba.
- A cobrança permanece desativada (`billingEnabled: false`).
- O plano e a licença não entram no backup JSON.
- Arquivos importados não podem alterar o plano.

## Interface

- O popup mostra a nova aba **Plano**.
- A tela informa acesso atual, uso, limite e recursos dos planos.
- O preço planejado aparece como R$ 9,90/mês ou R$ 89,90/ano.
- A interface informa que nenhuma cobrança está ativa.
- O gerenciador de acompanhados exibe o selo Fundador, Pro ou Gratuito.
- A camada final de legibilidade também aumenta o novo selo de plano.

## Regressões preservadas

- Identidade principal por Steam AppID e deduplicação de acompanhados.
- Capas, avaliações, preços, melhor loja e variação.
- Pausar, retomar, remover e atualizar acompanhamentos.
- Bloqueio e revisão de comparação incorreta.
- URL da oferta denunciada não reaparece.
- Jogo-base não usa preço de DLC, pacote ou edição diferente.
- O tipo oficial da Steam protege a busca.
- Ruído comercial de Steam Key/PC/GLOBAL não derruba uma correspondência exata.
- Histórico ignora preços iguais ou inferiores a R$ 1,00.
- Nenhuma chave externa IsThereAnyDeal é incorporada.

## Verificações executadas

- `node --check background.js`
- `node --check tracked-ui.js`
- `node --check steam.js`
- `node --check eneba.js`
- `node --check popup.js`
- `node tests/test_v213.js`
- Validação do JSON do manifesto.
- Teste de integridade do ZIP.

## Resultado

Trinta e sete verificações automatizadas da v2.13.0 foram aprovadas.
