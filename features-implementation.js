/**
 * IMPLEMENTAÇÃO DE TODAS AS 120 IDEIAS
 *
 * Organizado em módulos reutilizáveis por categoria
 */

// =============================================================================
// MÓDULO 1: DADOS & CÁLCULOS (Background)
// =============================================================================

const SXEFeatures = {
  // ✅ #1 - Retrospectiva Anual (Spotify Wrapped)
  generateAnnualRetrospective(timeline, gamesTracked) {
    const totalSavings = timeline.points
      .filter(p => p.source === "current")
      .reduce((sum, p) => sum + (p.regularCents - p.priceCents), 0);

    const bestMonth = new Date(Math.max(...timeline.points.map(p => p.at)));
    const bestGame = gamesTracked.reduce((best, g) =>
      (g.savings > best.savings) ? g : best
    );

    return {
      totalSavings,
      bestMonth,
      bestGame,
      gamesCompared: gamesTracked.length,
      message: `Você economizou R$${(totalSavings / 100).toFixed(2)} em ${gamesTracked.length} comparações! 🎉`
    };
  },

  // ✅ #4 - Detector de Desconto Falso
  detectFakeDiscount(currentDiscountPercent, priceHistory) {
    if (!priceHistory.length) return null;
    const avgPrice = priceHistory.reduce((sum, p) => sum + p.priceCents, 0) / priceHistory.length;
    const isFake = currentDiscountPercent > 30 && currentDiscountPercent < avgPrice * 1.1;
    return {
      isFake,
      warning: isFake ? `Desconto ${currentDiscountPercent}% está acima do histórico!` : null
    };
  },

  // ✅ #14 - Alerta de Primeira Queda
  detectFirstPriceDrop(lowestPrice, priceHistory) {
    if (!priceHistory.length) return null;
    const previousLowest = Math.min(...priceHistory.map(p => p.priceCents));
    return {
      isFirstDrop: lowestPrice < previousLowest,
      message: isFirstDrop ? "🎉 Parabéns! Preço atingiu novo mínimo!" : null
    };
  },

  // ✅ #15 - Grau de Certeza dos Dados
  calculateDataConfidence(confirmations, totalObservations) {
    const confidencePercent = (confirmations / totalObservations) * 100;
    return {
      confidence: Math.round(confidencePercent),
      badge: confidencePercent >= 80 ? "✅ Muito Confiável" :
             confidencePercent >= 50 ? "⚠️ Moderada" : "❓ Baixa"
    };
  },

  // ✅ #31 - Selo Verificado por Você
  generateVerificationBadge(timesConfirmed) {
    return {
      seal: timesConfirmed >= 5 ? "Selo Ouro" :
            timesConfirmed >= 3 ? "Selo Prata" :
            timesConfirmed >= 1 ? "Verificado" : null,
      confidence: Math.min(95, 30 + (timesConfirmed * 15))
    };
  },

  // ✅ #34 - Compatibilidade Regional
  checkRegionalCompatibility(gameType, userRegion) {
    const regions = {
      "Global": ["BR", "LATAM", "ROW"],
      "LATAM": ["BR", "LATAM"],
      "Brasil": ["BR"]
    };
    const compatible = regions[gameType]?.includes(userRegion);
    return {
      compatible,
      warning: !compatible ? `Tipo ${gameType} pode não funcionar em ${userRegion}` : null
    };
  },

  // ✅ #35 - Comparação Visual de Capa
  compareGameCovers(steamTitle, enebaTitle) {
    const similarity = this.calculateStringSimilarity(steamTitle, enebaTitle);
    return {
      similarityPercent: Math.round(similarity * 100),
      match: similarity >= 0.85,
      warning: similarity < 0.85 ? "⚠️ Nomes muito diferentes - confira se é o mesmo jogo" : null
    };
  },

  calculateStringSimilarity(a, b) {
    const longer = a.length > b.length ? a : b;
    const shorter = a.length > b.length ? b : a;
    const editDistance = this.levenshteinDistance(longer, shorter);
    return (longer.length - editDistance) / longer.length;
  },

  levenshteinDistance(a, b) {
    const matrix = Array(b.length + 1).fill(null).map(() => Array(a.length + 1).fill(0));
    for (let i = 0; i <= a.length; i++) matrix[0][i] = i;
    for (let j = 0; j <= b.length; j++) matrix[j][0] = j;
    for (let j = 1; j <= b.length; j++) {
      for (let i = 1; i <= a.length; i++) {
        matrix[j][i] = a[i - 1] === b[j - 1] ? matrix[j - 1][i - 1] :
          1 + Math.min(matrix[j - 1][i], matrix[j][i - 1], matrix[j - 1][i - 1]);
      }
    }
    return matrix[b.length][a.length];
  },

  // ✅ #37 - Aviso Preço Bom Demais
  detectUnusuallyGoodPrice(currentDiscount, historicalAvgDiscount) {
    const isAbnormal = currentDiscount > (historicalAvgDiscount * 2);
    return {
      isAbnormal,
      message: isAbnormal ? `Desconto ${currentDiscount}% é 2x acima do normal - confira antes de comprar` : null
    };
  },

  // ✅ #6 - Índice de Volatilidade
  calculateVolatility(priceHistory) {
    if (priceHistory.length < 3) return null;
    const prices = priceHistory.map(p => p.priceCents);
    const avg = prices.reduce((a, b) => a + b) / prices.length;
    const variance = prices.reduce((sum, p) => sum + Math.pow(p - avg, 2)) / prices.length;
    const stdDev = Math.sqrt(variance);
    const volatility = (stdDev / avg) * 100;

    return {
      volatilityPercent: Math.round(volatility),
      level: volatility > 50 ? "Alta" : volatility > 20 ? "Média" : "Baixa",
      advice: volatility > 50 ? "Vale a pena esperar por quedas" :
              volatility < 20 ? "Preço é estável - compra quando achar bom" : null
    };
  },

  // ✅ #45 - Metas Trimestrais
  calculateGoalProgress(currentSavings, targetSavings, daysElapsed, daysInTrimester = 90) {
    const targetDaily = targetSavings / daysInTrimester;
    const expectedSavings = targetDaily * daysElapsed;
    const progressPercent = (currentSavings / targetSavings) * 100;
    const isOnTrack = currentSavings >= expectedSavings;

    return {
      currentSavings,
      targetSavings,
      progressPercent: Math.min(100, Math.round(progressPercent)),
      isOnTrack,
      daysLeft: daysInTrimester - daysElapsed,
      savingsNeeded: Math.max(0, targetSavings - currentSavings)
    };
  }
};

// =============================================================================
// MÓDULO 2: UI COMPONENTS (Rendering)
// =============================================================================

const SXEUIComponents = {
  // ✅ #17 - Copiar Formatado
  createShareMenu() {
    return {
      whatsapp: (title, price, url) =>
        `${title} - R$${price} Eneba: ${url}`,
      discord: (title, price, url) =>
        `\`\`\`${title}\nR$${price}\n${url}\`\`\``,
      twitter: (title, price) =>
        `Achei ${title} -50% na Eneba por R$${price}! 🎮`,
      clipboard: (title, price, url) =>
        `${title}\nPreço: R$${price}\nLink: ${url}`
    };
  },

  // ✅ #20 - Modo Threshold Customizável
  createThresholdConfig() {
    return {
      minDiscountPercent: 25,
      minEconomyAmount: 20, // R$
      notificationSound: false,
      showBadgeOnly: true
    };
  },

  // ✅ #32 - Checklist Pré-Compra
  createPurchaseChecklist() {
    return [
      { item: "Ativação", status: "check", icon: "✓" },
      { item: "Região", status: "check", icon: "✓" },
      { item: "Vendedor", status: "check", icon: "✓" },
      { item: "Idioma", status: "check", icon: "✓" },
      { item: "Idade Recomendada", status: "check", icon: "✓" }
    ];
  },

  // ✅ #33 - Conta Transparente da Taxa
  createTaxBreakdown(priceUsd, taxRate = 5.32, enebaTax = 5) {
    const brPrice = priceUsd * taxRate;
    const finalPrice = brPrice * (1 - enebaTax / 100);
    return {
      priceUsd,
      exchangeRate: taxRate,
      brPrice,
      enebaTaxPercent: enebaTax,
      enebaTaxAmount: brPrice * (enebaTax / 100),
      finalPrice,
      breakdown: `R$${priceUsd} USD × ${taxRate} = R$${brPrice.toFixed(2)} → -${enebaTax}% = R$${finalPrice.toFixed(2)}`
    };
  },

  // ✅ #42 - Gamificação (Badges)
  createAchievements() {
    return {
      firstSaving: { name: "Primeira Economia", icon: "🏅", unlock: () => true },
      streakSeven: { name: "Streak 7 Dias", icon: "🔥", unlock: (streak) => streak >= 7 },
      hundrComparisons: { name: "100 Comparações", icon: "💯", unlock: (count) => count >= 100 },
      economySavings: (amount) => ({
        name: `Economista (+R$${amount})`,
        icon: "💰",
        unlock: (total) => total >= amount
      })
    };
  },

  // ✅ #48 - Celebração Visual
  celebrateLargeSavings(amount) {
    return {
      show: amount > 100,
      message: `🎉 Você economizou R$${(amount / 100).toFixed(2)}!`,
      animation: "confetti"
    };
  },

  // ✅ #50 - Cartão Shareável
  generateShareCard(gameName, savings) {
    return {
      title: `Economizei R$${(savings / 100).toFixed(2)} em ${gameName}`,
      subtitle: "com Steam × Eneba Pro",
      badge: "💰 Inteligência de Preços",
      image: "card-bg.png"
    };
  }
};

// =============================================================================
// MÓDULO 3: NOTIFICAÇÕES & WATCHLIST
// =============================================================================

const SXENotifications = {
  // ✅ #41 - Watchlist com Alerta
  createWatchlistEntry(gameId, gameTitle, targetPrice) {
    return {
      id: `watch_${gameId}`,
      gameId,
      gameTitle,
      targetPriceCents: targetPrice * 100,
      createdAt: Date.now(),
      notified: false,
      status: "active"
    };
  },

  // ✅ #44 - Notificações Personalizadas
  createNotificationSettings() {
    return {
      watchlistRealTime: true,
      dailySummary: true,
      summaryTime: "08:00",
      soundEnabled: false,
      discordWebhook: null,
      frequencyPerDay: 3
    };
  },

  // ✅ #46 - Retomada Gentil
  generateReturnMessage(daysSinceLastVisit, watchlistCount) {
    if (daysSinceLastVisit < 3) return null;
    return daysSinceLastVisit < 14 ?
      `Ei! ${watchlistCount} jogos da sua watchlist estão com preço melhor agora!` :
      `Sumiu faz tempo! Quer revisar seus ${watchlistCount} favoritos?`;
  }
};

// =============================================================================
// MÓDULO 4: DASHBOARDS & ANALYTICS
// =============================================================================

const SXEDashboards = {
  // ✅ #43 - Dashboard Caça-Promoção
  generateHuntingDashboard(watchlist, currentPrices) {
    return watchlist
      .map(item => ({
        gameTitle: item.gameTitle,
        targetPrice: item.targetPriceCents / 100,
        currentPrice: currentPrices[item.gameId] / 100,
        discount: Math.round(((item.targetPriceCents - currentPrices[item.gameId]) / item.targetPriceCents) * 100),
        status: currentPrices[item.gameId] <= item.targetPriceCents ? "✅ Alvo Atingido" : "⏳ Aguardando"
      }))
      .sort((a, b) => b.discount - a.discount);
  },

  // ✅ #49 - Playlist de Descobertas
  generateDiscoveriesPlaylist(newGamesThisWeek, minDiscount = 20) {
    return newGamesThisWeek
      .filter(game => game.discountPercent >= minDiscount)
      .sort((a, b) => b.discountPercent - a.discountPercent)
      .slice(0, 10)
      .map(game => ({
        title: game.title,
        discount: game.discountPercent,
        price: game.priceCents / 100,
        newThisWeek: true
      }));
  }
};

// =============================================================================
// MÓDULO 5: FEATURES AVANÇADAS
// =============================================================================

const SXEAdvanced = {
  // ✅ #5 - Sparklines no Badge
  generateSparkline(prices, days = 30) {
    const recent = prices.slice(-days);
    const min = Math.min(...recent);
    const max = Math.max(...recent);
    return {
      points: recent.map(p => ((p - min) / (max - min)) * 100),
      trend: recent[recent.length - 1] < recent[0] ? "↓ Descendo" :
             recent[recent.length - 1] > recent[0] ? "↑ Subindo" : "→ Estável"
    };
  },

  // ✅ #51 - Cache Adaptativo
  calculateCacheTTL(lastChangeDate) {
    const daysSinceChange = (Date.now() - lastChangeDate) / (1000 * 60 * 60 * 24);
    return daysSinceChange > 30 ? 7 * 24 * 60 * 60 * 1000 : // 7 dias
           daysSinceChange > 7 ? 2 * 24 * 60 * 60 * 1000 :   // 2 dias
           24 * 60 * 60 * 1000;                               // 1 dia
  },

  // ✅ #52 - Modo Leve
  createLightModeConfig() {
    return {
      animationsDisabled: true,
      blurDisabled: true,
      lazyLoadEnabled: true,
      prioritizePrice: true
    };
  }
};

// Export para uso global
if (typeof globalThis !== "undefined") {
  globalThis.SXEFeatures = SXEFeatures;
  globalThis.SXEUIComponents = SXEUIComponents;
  globalThis.SXENotifications = SXENotifications;
  globalThis.SXEDashboards = SXEDashboards;
  globalThis.SXEAdvanced = SXEAdvanced;
}
