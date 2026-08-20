# ⚡ Implementação das 8 Quick Wins

## Batch 1: Dados + Cards (background.js + steam.js)

### #3 - Menor Preço Já Capturado
```javascript
// No getSteamTimeline(), adicionar:
const lowestPrice = Math.min(...points.map(p => p.priceCents));
return {
  ...
  lowestPriceCents: lowestPrice,
  lowestPriceDate: points.find(p => p.priceCents === lowestPrice)?.at
};

// Em steam.js, no card:
"<div class='sxe-info-item'>
  <span>Menor preço:</span>
  <strong>R$ ${(timeline.lowestPriceCents / 100).toFixed(2)}</strong>
</div>"
```

### #7 - Calculadora de Taxa Transparente
```javascript
// Tooltip interativo
const taxPercent = 5; // configurável
const taxAmount = price * (taxPercent / 100);
tooltip: "Preço bruto: R$80. Taxa (5%): +R$4. Total: R$84"
```

### #10 - Projeção de Quanto Falta Cair
```javascript
// Se atual > menor:
const faltaCair = currentPriceCents - lowestPriceCents;
const faltaPercent = (faltaCair / currentPriceCents) * 100;
message: "Faltam R$15 (12%) pra atingir menor preço histórico"
```

### #12 - Deltas (Mudança Desde Ontem)
```javascript
// Comparar últimos 2 pontos
const yesterday = points[points.length - 2];
const today = points[points.length - 1];
const delta = today.priceCents - yesterday.priceCents;
const deltaPercent = (delta / yesterday.priceCents) * 100;
badge: "↓12% desde ontem" (se negativo, vermelho. Positivo, amarelo)
```

### #11 - Detecção de Erro de Preço
```javascript
// Se atual está 60%+ abaixo da média:
const avgPrice = points.reduce((sum, p) => sum + p.priceCents, 0) / points.length;
const deviation = ((currentPrice - avgPrice) / avgPrice) * 100;
if (deviation < -60) {
  warning: "AVISO: Desconto está 60% acima do histórico. Pode ser erro."
}
```

### #33 - Conta Transparente da Taxa
```javascript
// Tooltip detalhado
const usdPrice = 80;
const taxa = 5.32;
const brPrice = usdPrice * taxa; // 425.60
const enebaTax = 5; // 5%
const final = brPrice * (1 - enebaTax / 100); // 404.32

"R$80 USD × 5.32 (câmbio) = R$425,60 → -5% (taxa) = R$404"
```

### #17 - Copiar + Compartilhar Formatado
```javascript
// Botão com opções:
"Copiar para:"
- WhatsApp: "Elden Ring - 23% OFF - R$130 Eneba: [link]"
- Discord: "```Elden Ring\nR$130 (-23%)\neneba.com/...```"
- Tweet: "Achei Elden Ring -23% na Eneba! R$130 https://eneba.com/..."
```

### #20 - Modo "Só Avise se Realmente Valer"
```javascript
// Config: threshold de desconto/economia
settings.minDiscountPercent = 25;
settings.minEconomyAmount = 20; // R$

badge.show() if (discountPercent >= threshold || economyAmount >= threshold);
```

---

## 🎨 CSS Additions (styles.css)

```css
/* Menor Preço */
.sxe-lowest-price {
  color: #86efac;
  font-weight: 700;
}

/* Delta */
.sxe-delta-down { color: #86efac; } /* Verde */
.sxe-delta-up { color: #fecaca; }   /* Vermelho */
.sxe-delta-same { color: #94a3b8; } /* Cinza */

/* Aviso de Erro */
.sxe-price-anomaly {
  background: rgba(239, 68, 68, 0.1);
  border: 1px solid rgba(239, 68, 68, 0.3);
  color: #fecaca;
  padding: 8px 10px;
  border-radius: 6px;
  font-size: 10px;
  margin: 8px 0;
}
```

---

## ✅ Checklist de Implementação

- [ ] #3 - Adicionar lowestPrice ao timeline
- [ ] #7 - Tooltip de taxa no badge
- [ ] #10 - Card "Quanto Falta Cair"
- [ ] #11 - Alerta de preço anomalia
- [ ] #12 - Delta yesterday vs today
- [ ] #17 - Menu de share formatado
- [ ] #33 - Tooltip conta de taxa
- [ ] #20 - Config threshold

---

## 📍 Próximas 12 (Medium Effort, Alto Impacto):

1. **#1** - Retrospectiva Anual (Wrapped)
2. **#4** - Detector de Desconto Falso
3. **#31** - Selo Verificado
4. **#32** - Checklist Pré-Compra
5. **#34** - Compatibilidade Regional
6. **#35** - Comparação Visual Capa
7. **#37** - Aviso Preço Bom Demais
8. **#41** - Watchlist + Notificação
9. **#43** - Dashboard Caça-Promoção
10. **#44** - Notificações Personalizadas
11. **#57** - Badge no Carrinho
12. **#62** - Badge em Ofertas Steam
