# Steam → Eneba — v2.7.1

## Novo funcionamento

A extensão agora mostra o preço anunciado na Eneba diretamente dentro da Steam.

### Página inicial, pesquisa e listas da Steam

- Identifica cards de jogos por AppID, link, título, imagem e preço.
- Consulta apenas produtos próximos da área visível para não abrir pesquisas desnecessárias.
- Mostra um selo compacto com:
  - preço anunciado na Eneba;
  - economia percentual e em reais;
  - indicação quando a Steam continua mais barata;
  - aviso para revisar região, Gift, conta ou correspondência duvidosa.
- Clicar no selo abre a oferta encontrada na Eneba.
- Quando o título não está exposto no HTML, tenta identificá-lo pelo Steam AppID.

### Página individual de um jogo

- A pesquisa da Eneba é feita automaticamente.
- O painel mostra preço da Steam, preço anunciado na Eneba e preço estimado com a taxa configurada.
- O botão **Atualizar preço da Eneba** força uma nova consulta sem usar o cache.

## Desempenho

- Consultas em lotes de dois produtos.
- No máximo duas pesquisas da Eneba ao mesmo tempo.
- Cache positivo por uma hora e cache de ausência por quinze minutos.
- MutationObserver e IntersectionObserver acompanham cards carregados dinamicamente.

## Segurança da comparação

O selo fica amarelo quando encontra:

- Steam Gift;
- conta pronta em vez de chave;
- região potencialmente incompatível com o Brasil;
- compatibilidade de título inferior a 72%.

O preço exibido no selo é o preço anunciado na Eneba. O checkout pode incluir taxas.
