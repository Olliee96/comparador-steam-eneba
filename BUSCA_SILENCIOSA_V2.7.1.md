# Busca silenciosa Steam → Eneba — v2.7.1

## Comportamento

- A Steam envia o título do jogo ao service worker.
- O service worker consulta o HTML da busca da Eneba em segundo plano.
- Os cards de produto, preços em BRL, região e tipo Steam Key/Gift são extraídos sem criar aba.
- O melhor candidato compatível retorna para o selo da Steam.
- O resultado positivo fica em cache por 1 hora; resultados vazios por 15 minutos.
- A página da Eneba somente abre quando o usuário clica no selo ou no link de pesquisa manual.

## Falhas

Se a Eneba bloquear ou devolver HTML incompleto, a extensão mostra uma mensagem de falha silenciosa. Ela não cria uma aba escondida como fallback, evitando qualquer salto ou piscar de página.
