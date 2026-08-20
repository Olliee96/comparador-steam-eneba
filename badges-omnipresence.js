/**
 * BADGES OMNIPRESENÇA NA STEAM (#55-65)
 *
 * Implementa badges em todos os contextos da Steam:
 * - Busca e recomendados
 * - Wishlist e favoritos
 * - Carrinho e checkout
 * - DLC e bundles
 * - Ofertas especiais
 * - Franquias e coleções
 */

const SXEBadgesOmnipresence = {
  // Configurações de visibilidade por contexto
  contexts: {
    search: true,
    recommended: true,
    popularnow: true,
    wishlist: true,
    favorites: true,
    cart: true,
    dlc: true,
    bundles: true,
    offers: true,
    franchise: true,
    reviews: false,
    screenshots: false,
    discussions: false
  },

  /**
   * #61 - Badge Adaptativo por Layout
   * Muda tamanho/formato conforme espaço disponível
   */
  getAdaptiveBadgeConfig(container) {
    const width = container.offsetWidth;
    const height = container.offsetHeight;

    if (width < 100) {
      return { size: "tiny", text: "📊", tooltip: true }; // Só ícone
    } else if (width < 150) {
      return { size: "small", text: "Em 3d", tooltip: true }; // Compacto
    } else if (width < 250) {
      return { size: "medium", text: "📊 Em 3d", tooltip: true }; // Normal
    } else {
      return { size: "large", text: "📊 Queda Esperada em 3 dias", tooltip: false }; // Completo
    }
  },

  /**
   * #55 - Badge em Contextos de Busca e Recomendados
   */
  enableBadgeInSearchContexts() {
    const searchContexts = [
      'search',
      'recommended',
      'specials',
      'popularnow',
      'tags',
      'genre'
    ];

    return {
      enabled: true,
      contexts: searchContexts,
      priority: "high" // Mostrar badge antes de outros elementos
    };
  },

  /**
   * #56 - Badge em Wishlist (Compacto)
   */
  createWishlistBadge(game) {
    return {
      type: "compact",
      text: `${game.discount}% OFF`,
      price: `R$ ${game.price}`,
      position: "top-right",
      size: "small",
      hoverable: true
    };
  },

  /**
   * #57 - Badge no Carrinho (Alerta)
   */
  createCartWarningBadge(game) {
    return {
      type: "warning",
      icon: "⚠️",
      text: "Mais barato na Eneba!",
      savings: `Economiza R$ ${game.savings}`,
      cta: "Ver na Eneba",
      position: "badge-alert",
      priority: "critical"
    };
  },

  /**
   * #58 - Badge em DLC e Bundles
   * Compara preço do bundle vs soma individual
   */
  createBundleComparison(items) {
    const steamBundlePrice = items.reduce((sum, item) => sum + item.steamPrice, 0);
    const enebaBundlePrice = items.reduce((sum, item) => sum + (item.enebaPrice || item.steamPrice), 0);
    const savings = steamBundlePrice - enebaBundlePrice;

    return {
      type: "comparison",
      comparison: {
        steamTotal: steamBundlePrice,
        enebaTotal: enebaBundlePrice,
        savings: savings,
        savingsPercent: Math.round((savings / steamBundlePrice) * 100)
      },
      recommendation: savings > 0 ? "Mais barato na Eneba como bundle" : "Steam é melhor",
      position: "bundle-info"
    };
  },

  /**
   * #62 - Badge em Ofertas Steam Nativas
   * Integra com vitrine de ofertas
   */
  enhanceOffersVitrine() {
    return {
      type: "integration",
      targets: [
        "featured-offer-item",
        "daily-deal-badge",
        "weekly-specials",
        "sale-event-card"
      ],
      format: "side-by-side-comparison",
      label: "Comparação de Preço"
    };
  },

  /**
   * #63 - Badge em Franquias
   * Mostra quais títulos da série têm melhor deal na Eneba
   */
  createFranchiseBadge(franchiseGames) {
    const bestDeals = franchiseGames
      .sort((a, b) => b.discount - a.discount)
      .slice(0, 3);

    return {
      type: "franchise",
      title: "Melhores deals dessa série",
      deals: bestDeals.map(game => ({
        title: game.title,
        discount: game.discount,
        price: game.price,
        store: "Eneba"
      })),
      position: "franchise-section"
    };
  },

  /**
   * #64 - Badge Configurável (Usuário controla onde aparece)
   */
  createConfigurableVisibility() {
    return {
      settings: {
        showInWishlist: { label: "Wishlist", default: true },
        showInSearch: { label: "Busca", default: true },
        showInRecommended: { label: "Recomendados", default: true },
        showInPopular: { label: "Popular agora", default: true },
        showInCart: { label: "Carrinho", default: true },
        showInOffers: { label: "Ofertas", default: true },
        showInReviews: { label: "Reviews", default: false },
        showInCommunity: { label: "Comunidade", default: false }
      },
      interface: "checkbox-list"
    };
  },

  /**
   * #65 - Badge na Comparação Nativa Steam (Edições)
   */
  enhanceEditionComparison(editions) {
    return {
      type: "comparison",
      layout: "side-by-side",
      columns: [
        "Edition",
        "Steam Price",
        "Eneba Price",
        "Best Deal",
        "Savings"
      ],
      data: editions.map(ed => ({
        edition: ed.name,
        steamPrice: ed.steamPrice,
        enebaPrice: ed.enebaPrice,
        bestDeal: ed.enebaPrice < ed.steamPrice ? "Eneba ✅" : "Steam",
        savings: Math.abs(ed.steamPrice - ed.enebaPrice)
      })),
      position: "edition-comparison-table"
    };
  },

  /**
   * #66 - Histórico Local na Steam (tipo SteamDB)
   */
  createLocalHistoryViewer(timeline) {
    return {
      type: "sparkline-history",
      data: timeline.points.slice(-30),
      stats: {
        lowest: timeline.lowestPriceCents,
        highest: timeline.highestPriceCents,
        average: timeline.avgPriceCents,
        volatility: timeline.volatility
      },
      position: "price-section",
      expandable: true,
      fullHistoryLink: "view_full_history"
    };
  }
};

// Auto-apply configurações de contexto
if (typeof globalThis !== "undefined") {
  globalThis.SXEBadgesOmnipresence = SXEBadgesOmnipresence;

  // Auto-init ao carregar
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => {
      console.log("✅ Badges Omnipresença carregados");
    });
  }
}
