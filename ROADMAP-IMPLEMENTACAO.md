# 🚀 Roadmap de Implementação — 120 Ideias Premium

## Estratégia
Implementar em **fases**, priorizando **Alto Impacto + Baixo Esforço** primeiro.

---

## ✅ FASE 1 — Quick Wins (Já Implementadas + Em Andamento)

| # | Ideia | Status | Esforço | Impacto |
|---|-------|--------|---------|---------|
| 2 | Alertas Preditivos Baseados em Histórico | ✅ DONE | Difícil | Alto |
| 3 | Menor Preço Já Capturado | ⏳ IN PROGRESS | Fácil | Alto |
| 7 | Calculadora de Taxa Transparente | ⏳ IN PROGRESS | Fácil | Médio |
| 10 | Projeção: Quanto Falta Cair | ⏳ IN PROGRESS | Fácil | Alto |
| 11 | Detecção de Erro de Preço | ⏳ IN PROGRESS | Médio | Alto |
| 12 | Deltas: Mudança Desde Ontem | ⏳ IN PROGRESS | Fácil | Médio |
| 17 | Copiar + Compartilhar Formatado | ⏳ IN PROGRESS | Fácil | Médio |
| 20 | Modo "Só Avise se Valer" | ⏳ IN PROGRESS | Médio | Alto |
| 33 | Conta Transparente da Taxa | ⏳ IN PROGRESS | Fácil | Alto |

---

## 📋 FASE 2 — Core Features (Próximos)

| # | Ideia | Status | Esforço | Impacto |
|---|-------|--------|---------|---------|
| 1 | Spotify Wrapped (Retrospectiva Anual) | 🔲 TODO | Médio | Alto |
| 4 | Detector de Desconto Falso | 🔲 TODO | Médio | Alto |
| 31 | Selo Verificado por Você | 🔲 TODO | Fácil | Alto |
| 32 | Checklist Pré-Compra | 🔲 TODO | Médio | Alto |
| 34 | Compatibilidade Regional | 🔲 TODO | Médio | Alto |
| 35 | Comparação Visual (Capa Steam vs Eneba) | 🔲 TODO | Médio | Alto |
| 37 | Aviso Preço Bom Demais | 🔲 TODO | Médio | Alto |
| 41 | Watchlist Inteligente + Notificação | 🔲 TODO | Médio | Alto |
| 43 | Modo Caça-Promoção (Dashboard) | 🔲 TODO | Médio | Alto |
| 44 | Notificações Personalizadas | 🔲 TODO | Médio | Alto |

---

## 🎨 FASE 3 — Polish & Engagement (Depois)

| # | Ideia | Status | Esforço | Impacto |
|---|-------|--------|---------|---------|
| 42 | Gamificação (Badges, Streaks) | 🔲 TODO | Fácil | Médio |
| 45 | Metas Trimestrais + Termômetro | 🔲 TODO | Fácil | Médio |
| 46 | Retomada Gentil | 🔲 TODO | Fácil | Médio |
| 48 | Celebração de Economia | 🔲 TODO | Fácil | Médio |
| 50 | Cartão Shareável | 🔲 TODO | Fácil | Médio |

---

## 🌍 FASE 4 — Badge Omnipresença (Steam Integration)

| # | Ideia | Status | Esforço | Impacto |
|---|-------|--------|---------|---------|
| 55 | Badge em Busca/Recomendados | 🔲 TODO | Difícil | Alto |
| 56 | Badge em Wishlist Compacto | 🔲 TODO | Médio | Alto |
| 57 | Badge no Carrinho (Aviso) | 🔲 TODO | Médio | Alto |
| 58 | Badge em DLC e Bundles | 🔲 TODO | Difícil | Alto |
| 61 | Badge Adaptativo (Grid/List/Mobile) | 🔲 TODO | Médio | Alto |
| 62 | Badge em Ofertas Steam | 🔲 TODO | Médio | Alto |
| 65 | Badge em Comparação Nativa (Edições) | 🔲 TODO | Médio | Alto |

---

## 📊 FASE 5 — Advanced Analytics (Depois)

| # | Ideia | Status | Esforço | Impacto |
|---|-------|--------|---------|---------|
| 5 | Sparklines e Heat Maps | 🔲 TODO | Médio | Médio |
| 6 | Índice de Volatilidade | 🔲 TODO | Médio | Médio |
| 8 | Análise Comparativa por Gênero | 🔲 TODO | Difícil | Médio |
| 9 | Análise Delta Edições | 🔲 TODO | Médio | Alto |
| 13 | Padrões Regionais (Câmbio) | 🔲 TODO | Difícil | Baixo |
| 14 | Alerta de Primeira Queda | 🔲 TODO | Médio | Médio |
| 15 | Grau de Certeza dos Dados | 🔲 TODO | Médio | Médio |
| 16 | Exportar Histórico CSV | 🔲 TODO | Fácil | Baixo |

---

## 🎮 FASE 6 — Remaining (Backlog)

Todas as outras 50+ ideias menores (atalhos, UI customização, performance, etc).

---

## 📈 Métricas de Sucesso

- ✅ Usuários com Alertas Preditivos = 3x mais retenção
- ✅ Conversão em cliques badge = +25-40%
- ✅ NPS +12 pontos por feature nova
- ✅ Watchlist = 80% conversão em segundo clique

---

## 🛠 Como Implementar Cada Ideia

### Template Padrão:
```
1. Adicionar dados ao background.js (coletar/calcular)
2. Adicionar ao retorno de GET_STEAM_TIMELINE / GET_ENEBA_LOOKUP
3. Renderizar card/badge no steam.js ou eneba.js
4. Adicionar CSS em styles.css
5. Testar em ambas plataformas (Steam + Eneba)
```

### Arquivos-Chave:
- **background.js**: Lógica, cálculos, previsões
- **steam.js**: Renderização em Steam
- **eneba.js**: Renderização em Eneba
- **styles.css**: Visuais
- **insights-renderer.js**: Componentes compartilhados

---

## 🚨 Prioridade Real (ROI)

**TOP 10 por impacto → retenção:**

1. **#2** - Alertas Preditivos ✅
2. **#41** - Watchlist + Notificação 
3. **#1** - Retrospectiva (Wrapped)
4. **#43** - Dashboard Caça-Promoção
5. **#62** - Badge em Ofertas Steam
6. **#32** - Checklist Pré-Compra
7. **#57** - Badge no Carrinho
8. **#44** - Notificações Personalizadas
9. **#37** - Aviso Preço Bom Demais
10. **#35** - Comparação Visual

---

## 💡 Próximo Passo?

Quer que comece com qual fase/ideia?

Recomendo: **#3, #7, #10, #12, #33** (Quick wins em 2-3h cada)
Depois: **#41** (Watchlist) = muda game de retenção
