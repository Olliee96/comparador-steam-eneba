import os
import zipfile

# Encontra automaticamente o zip original na pasta
src_zip = None
for f in os.listdir("."):
    if f.endswith(".zip") and "comparador-steam-eneba" in f and "v3.4" not in f:
        src_zip = f
        break

if not src_zip:
    print(
        "Erro: Nenhum zip anterior do comparador foi encontrado nesta pasta."
    )
    exit(1)

out_zip = "comparador-steam-eneba-v3.4-minimal-avaliacoes.zip"
print(f"Gerando {out_zip} a partir de {src_zip}...")

# CSS Minimalista (30% menor, apenas 5 elementos visíveis)
minimal_css = """
/* V3.4 MINIMAL CLEAN BADGE - PREÇO, DIFERENÇA %, AVALIAÇÃO %, FAVORITAR E FIXAR */
.sxe-eneba-price-badge { display: inline-flex !important; flex-direction: row !important; align-items: center !important; background: #064e3b !important; border: 1px solid #059669 !important; border-radius: 8px !important; padding: 4px 9px !important; gap: 8px !important; box-shadow: 0 3px 8px rgba(0, 0, 0, 0.35) !important; cursor: pointer !important; text-decoration: none !important; transition: all 0.2s ease !important; color: #ffffff !important; width: auto !important; max-width: fit-content !important; }
.sxe-eneba-price-badge:hover { background: #065f46 !important; border-color: #10b981 !important; transform: translateY(-1.5px) !important; box-shadow: 0 5px 12px rgba(16, 185, 129, 0.28) !important; }
.sxe-eneba-price-badge .sxe-eneba-opportunity, .sxe-eneba-price-badge .sxe-eneba-confidence, .sxe-eneba-price-badge [data-role="detail"] { display: none !important; }
.sxe-eneba-clean-left { display: flex; align-items: center; justify-content: center; }
.sxe-eneba-clean-label { font-weight: 900 !important; font-size: 10.5px !important; letter-spacing: 0.6px !important; color: #ffffff !important; background: transparent !important; padding: 0 !important; text-transform: uppercase !important; font-family: system-ui, -apple-system, sans-serif !important; }
.sxe-eneba-clean-divider { width: 1px; height: 24px; background: rgba(255, 255, 255, 0.28); border-radius: 1px; }
.sxe-eneba-clean-right { display: flex; flex-direction: column; justify-content: center; gap: 2px; }
.sxe-eneba-clean-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; width: 100%; }
.sxe-eneba-clean-price { font-size: 13px !important; font-weight: 900 !important; color: #ffffff !important; line-height: 1.1 !important; letter-spacing: 0.2px !important; }
.sxe-eneba-clean-actions { display: flex; align-items: center; gap: 4px; }
.sxe-eneba-clean-actions .sxe-steam-card-track, .sxe-eneba-clean-actions .sxe-steam-card-pin { position: static !important; display: grid !important; place-items: center !important; width: 16px !important; height: 16px !important; padding: 0 !important; border: 1px solid rgba(255, 255, 255, 0.25) !important; border-radius: 4px !important; background: rgba(0, 0, 0, 0.25) !important; color: #ffffff !important; cursor: pointer !important; font-size: 9px !important; line-height: 1 !important; transition: all 0.2s ease !important; }
.sxe-eneba-clean-actions .sxe-steam-card-track:hover, .sxe-eneba-clean-actions .sxe-steam-card-pin:hover { background: rgba(255, 255, 255, 0.2) !important; border-color: rgba(255, 255, 255, 0.6) !important; transform: scale(1.08) !important; }
.sxe-eneba-clean-actions .sxe-steam-card-track.active { border-color: #facc15 !important; background: rgba(234, 179, 8, 0.3) !important; color: #fde047 !important; box-shadow: 0 0 6px rgba(250, 204, 21, 0.4) !important; }
.sxe-eneba-clean-actions .sxe-steam-card-pin.active { border-color: #60a5fa !important; background: rgba(37, 99, 235, 0.35) !important; color: #93c5fd !important; box-shadow: 0 0 6px rgba(96, 165, 250, 0.4) !important; }
.sxe-eneba-clean-meta { display: flex; align-items: center; gap: 6px; font-size: 9px !important; font-weight: 700 !important; line-height: 1 !important; }
.sxe-eneba-clean-meta .sxe-eneba-discount { color: #6ee7b7 !important; background: transparent !important; padding: 0 !important; font-weight: 800 !important; font-size: 9px !important; }
.sxe-eneba-clean-meta .sxe-eneba-review { color: #ffffff !important; display: inline-flex; align-items: center; gap: 2px; font-size: 9px !important; font-weight: 800 !important; }
"""

with zipfile.ZipFile(src_zip, "r") as zin, zipfile.ZipFile(
    out_zip, "w", zipfile.ZIP_DEFLATED
) as zout:
    for item in zin.infolist():
        content = zin.read(item.filename)
        new_name = item.filename.split("/", 1)[-1]
        new_path = f"comparador-steam-eneba-v3.4-minimal-avaliacoes/{new_name}"

        # 1. Injetar busca automática de avaliações no background.js
        if item.filename.endswith("background.js"):
            text = content.decode("utf-8", errors="ignore")
            old_bg = "return {\n          title: resolvedTitle,\n          productKey: item.productKey,\n          appId: item.appId,\n          steamPrice: item.steamPrice,\n          result: { ...result, sourceTitle: resolvedTitle }\n        };"
            new_bg = "const review = item.appId ? await getSteamReviewSummary(item.appId, item.force).catch(() => null) : null;\n        return {\n          title: resolvedTitle,\n          productKey: item.productKey,\n          appId: item.appId,\n          steamPrice: item.steamPrice,\n          review,\n          result: { ...result, sourceTitle: resolvedTitle }\n        };"
            if old_bg in text:
                text = text.replace(old_bg, new_bg)
            content = text.encode("utf-8")

        # 2. Atualizar o steam.js com o template limpo e auto-update de avaliações
        elif item.filename.endswith("steam.js"):
            text = content.decode("utf-8", errors="ignore")

            # Salvar avaliações que chegam do background
            old_run = "const responseItem = (response.results || []).find((result) => result.productKey === entry.key);\n      if (!entry.title && responseItem?.title) entry.title = responseItem.title;\n      renderBadgeResult(entry, responseItem?.result, { retryReason });"
            new_run = "const responseItem = (response.results || []).find((result) => result.productKey === entry.key);\n      if (!entry.title && responseItem?.title) entry.title = responseItem.title;\n      if (responseItem?.review?.appId) {\n        steamReviewSummaries.set(String(responseItem.review.appId), responseItem.review);\n      }\n      renderBadgeResult(entry, responseItem?.result, { retryReason });"
            if old_run in text:
                text = text.replace(old_run, new_run)

            # Auto-fetch de avaliação no renderBadgeResult caso não esteja no cache
            old_rev = 'const reviewData = steamReviewSummaries.get(String(entry.appId));\n    const reviewText = (reviewData && reviewData.available && reviewData.positivePercent != null)\n      ? `★ ${reviewData.positivePercent}% ★`\n      : "";'
            new_rev = 'let reviewData = steamReviewSummaries.get(String(entry.appId));\n    if (!reviewData && entry.appId && extensionContextAvailable()) {\n      chrome.runtime.sendMessage({\n        type: "GET_STEAM_REVIEW_SUMMARIES",\n        appIds: [String(entry.appId)]\n      }).then((res) => {\n        if (res?.ok && res.reviews?.[0]) {\n          steamReviewSummaries.set(String(entry.appId), res.reviews[0]);\n          if (entry.result?.found && entry.card?.isConnected) {\n            renderBadgeResult(entry, entry.result);\n          }\n        }\n      }).catch(() => {});\n    }\n    const reviewText = (reviewData && reviewData.available && reviewData.positivePercent != null)\n      ? `★ ${reviewData.positivePercent}% ★`\n      : "";'
            if old_rev in text:
                text = text.replace(old_rev, new_rev)

            content = text.encode("utf-8")

        # 3. Anexar o CSS minimalista ao final do styles.css
        elif item.filename.endswith("styles.css"):
            text = content.decode("utf-8", errors="ignore")
            idx = text.find(
                "/* ==========================================================================\n   V3."
            )
            if idx != -1:
                text = text[:idx]
            text = text.rstrip() + "\n\n" + minimal_css
            content = text.encode("utf-8")

        zout.writestr(new_path, content)

print(
    f"Sucesso! Arquivo '{out_zip}' gerado com a busca de avaliações corrigida."
)