// Zero-dependency dual-rail affiliate swap widget logic (deBridge DLN + CoW Protocol).
// Recorded fallback snapshots captured live on 2026-12-22 via public quote APIs.

export const DEBRIDGE_USDC_BASE = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
export const DEBRIDGE_USDC_ARB = "0xaf88d065e77c8cC2239327C5EDb3A432268e5831";
export const COW_ROUTES = {
  base: {
    chainId: 8453,
    sellToken: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
    buyToken: "0x4200000000000000000000000000000000000006",
    sellDecimals: 6,
    buyDecimals: 18,
    sellSymbol: "USDC",
    buySymbol: "WETH",
    endpoint: "https://api.cow.fi/base/api/v1/quote"
  },
  mainnet: {
    chainId: 1,
    sellToken: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",
    buyToken: "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2",
    sellDecimals: 6,
    buyDecimals: 18,
    sellSymbol: "USDC",
    buySymbol: "WETH",
    endpoint: "https://api.cow.fi/mainnet/api/v1/quote"
  }
};

// Real 2026-12-22 API captures (scaled cleanly for display when offline/CORS-blocked)
export const SNAPSHOTS = {
  debridge: {
    capturedAt: "2026-12-22",
    srcAmountRaw: "100184706",
    originUsd: 100,
    dstAmountRaw: "99420419",
    protocolFeeBps: 4,
    takerMarginBps: 4,
    affiliateFeeBps: 50,
    affiliateFeeRaw: "500723",
    operatingExpenseRaw: "184706",
    approxDelaySec: 1
  },
  cowBase: {
    capturedAt: "2026-12-22",
    sellAmountRaw: "99996790",
    buyAmountRaw: "68213339070867226",
    feeAmountRaw: "3210",
    protocolFeeBps: 2,
    appDataHash: "0x4fa2419ce53a56bdf405b806a3300631fba74c18d3dbdcb9971eba4f7f7a6390"
  },
  cowMainnet: {
    capturedAt: "2026-12-22",
    sellAmountRaw: "99946917",
    buyAmountRaw: "68182819719876434",
    feeAmountRaw: "53083",
    protocolFeeBps: 2,
    appDataHash: "0x4fa2419ce53a56bdf405b806a3300631fba74c18d3dbdcb9971eba4f7f7a6390"
  }
};

export function isValidAddress(addr) {
  return /^0x[a-fA-F0-9]{40}$/.test(String(addr || "").trim());
}

/**
 * Computes CoW sell-order net buyAmount AFTER deducting partnerFee.volumeBps.
 * CoW /api/v1/quote hashes appData.metadata.partnerFee but does NOT subtract it
 * from quote.buyAmount in the returned quote payload.
 */
export function computeCowNetBuyAmount(rawBuyAmountStr, volumeBps) {
  const buy = BigInt(rawBuyAmountStr);
  const bps = BigInt(Math.max(0, Math.min(100, Math.round(Number(volumeBps)))));
  const feeAmount = (buy * bps) / 10000n;
  return {
    quotedBuyAmount: buy.toString(),
    partnerFeeBuyToken: feeAmount.toString(),
    netBuyAmountToSign: (buy - feeAmount).toString()
  };
}

export function buildCowAppData(volumeBps, recipient) {
  return {
    version: "1.3.0",
    metadata: {
      partnerFee: {
        volumeBps: Math.max(1, Math.min(100, Math.round(Number(volumeBps)))),
        recipient
      }
    }
  };
}

export function formatUnits(rawStr, decimals, maxFrac = 6) {
  const val = BigInt(rawStr);
  const neg = val < 0n;
  const abs = neg ? -val : val;
  const base = 10n ** BigInt(decimals);
  const whole = abs / base;
  const frac = (abs % base).toString().padStart(decimals, "0").slice(0, maxFrac).replace(/0+$/, "");
  return `${neg ? "-" : ""}${whole.toString()}${frac ? "." + frac : ""}`;
}

export function estimateMonthlyRevenue(volumeUsd, bps) {
  const vol = Math.max(0, Number(volumeUsd) || 0);
  const rate = Math.max(0, Number(bps) || 0) / 10000;
  const monthly = vol * rate;
  const annual = monthly * 12;
  const paybackMonths = monthly > 0 ? 2500 / monthly : Infinity;
  return { monthly, annual, paybackMonths };
}

function initUI() {
  const el = (id) => document.getElementById(id);
  let activeRail = "debridge";
  let lastDataMode = "snap";
  let lastQuote = null;

  const setKvRows = (rows) => {
    const container = el("quoteSummary");
    container.textContent = "";
    for (const [k, v] of rows) {
      const row = document.createElement("div");
      row.className = "kv";
      const label = document.createElement("span");
      label.textContent = k;
      const val = document.createElement("strong");
      val.textContent = v;
      row.append(label, val);
      container.append(row);
    }
  };

  const renderRevenue = () => {
    const bps = Number(el("feeBpsRange").value);
    const vol = Number(el("volumeInput").value);
    const { monthly, annual, paybackMonths } = estimateMonthlyRevenue(vol, bps);
    el("revMonthly").textContent = `$${Math.round(monthly).toLocaleString("en-US")}`;
    el("revAnnual").textContent = `$${Math.round(annual).toLocaleString("en-US")}`;
    el("revPayback").textContent = Number.isFinite(paybackMonths)
      ? (paybackMonths < 1 ? "< 1 mo" : `~${paybackMonths.toFixed(1)} mo`)
      : "—";
  };

  const updateRailUI = () => {
    const isDebridge = activeRail === "debridge";
    el("tabDebridge").classList.toggle("active", isDebridge);
    el("tabCow").classList.toggle("active", !isDebridge);
    el("tabDebridge").setAttribute("aria-selected", String(isDebridge));
    el("tabCow").setAttribute("aria-selected", String(!isDebridge));
    el("debridgeRouteField").classList.toggle("hidden", !isDebridge);
    el("cowChainField").classList.toggle("hidden", isDebridge);

    const slider = el("feeBpsRange");
    slider.max = isDebridge ? "1000" : "100";
    if (Number(slider.value) > Number(slider.max)) slider.value = slider.max;
    el("feeCapLabel").textContent = isDebridge ? "deBridge max: 1,000 bps" : "CoW protocol cap: 100 bps";

    const notice = el("railNotice");
    if (isDebridge) {
      notice.className = "notice ok";
      notice.textContent = "deBridge DLN: affiliateFeePercent is deducted automatically inside the quote. On EVM chains, payouts settle directly to affiliateFeeRecipient per filled order (Solana requires claim).";
    } else {
      notice.className = "notice";
      notice.textContent = "Critical CoW Gotcha: POST /api/v1/quote validates & hashes appData.metadata.partnerFee (volumeBps capped at 100 bps), but does NOT deduct it from quote.buyAmount. Frontend MUST subtract volumeBps before EIP-712 signing. Partner payouts settle periodically.";
    }
    renderSnapshotOrQuote(false);
  };

  const renderSnapshotOrQuote = (isLive) => {
    const bps = Number(el("feeBpsRange").value);
    const amountUsd = Math.max(1, Number(el("amountInput").value) || 100);
    const recipient = el("recipientInput").value.trim();
    const safeRecipient = isValidAddress(recipient) ? recipient : "0x0000000000000000000000000000000000000002";

    el("feeBpsLabel").textContent = String(bps);
    el("feePctLabel").textContent = `${(bps / 100).toFixed(2)}%`;

    const pill = el("dataSourcePill");
    lastDataMode = isLive ? "live" : "snap";
    pill.className = `status-pill ${isLive ? "live" : "snap"}`;
    pill.textContent = isLive ? "Live API Quote" : "Snapshot · 2026-12-22";

    if (activeRail === "debridge") {
      const ratio = amountUsd / 100;
      const protocolFeeUsd = isLive && lastQuote?.protocolFeeUsd != null
        ? lastQuote.protocolFeeUsd
        : amountUsd * (SNAPSHOTS.debridge.protocolFeeBps / 10000);
      const affiliateFeeUsd = isLive && lastQuote?.affiliateFeeUsd != null
        ? lastQuote.affiliateFeeUsd
        : amountUsd * (bps / 10000);
      const takerAndGasUsd = isLive && lastQuote?.takerAndGasUsd != null
        ? lastQuote.takerAndGasUsd
        : ratio * (0.039857 + 0.183634 + 0.184706);
      const estOut = isLive && lastQuote?.dstOutStr
        ? lastQuote.dstOutStr
        : Math.max(0, amountUsd - protocolFeeUsd - affiliateFeeUsd - takerAndGasUsd).toFixed(4);

      setKvRows([
        ["Route", "Base USDC → Arbitrum USDC"],
        ["Estimated Out", `${estOut} USDC`],
        ["DLN Protocol Fee (4 bps)", `$${protocolFeeUsd.toFixed(4)}`],
        [`Affiliate Fee (${bps} bps)`, `$${affiliateFeeUsd.toFixed(4)} (auto EVM payout)`],
        ["Est. Fulfillment Delay", `~${lastQuote?.delaySec ?? SNAPSHOTS.debridge.approxDelaySec}s`],
        ["Address Valid", isValidAddress(recipient) ? "Yes" : "Fallback placeholder used"]
      ]);

      const query = {
        srcChainId: 8453,
        srcChainTokenIn: DEBRIDGE_USDC_BASE,
        srcChainTokenInAmount: String(Math.round(amountUsd * 1e6)),
        dstChainId: 42161,
        dstChainTokenOut: DEBRIDGE_USDC_ARB,
        dstChainTokenOutAmount: "auto",
        affiliateFeePercent: Number((bps / 100).toFixed(2)),
        affiliateFeeRecipient: safeRecipient
      };
      el("payloadPreview").textContent = JSON.stringify({
        endpoint: "GET https://dln.debridge.finance/v1.0/dln/order/create-tx",
        params: query,
        settlement: "Auto on-chain to affiliateFeeRecipient (EVM)"
      }, null, 2);
    } else {
      const chainKey = el("cowChain").value;
      const route = COW_ROUTES[chainKey];
      const snap = chainKey === "base" ? SNAPSHOTS.cowBase : SNAPSHOTS.cowMainnet;
      const rawBuy = isLive && lastQuote?.buyAmount
        ? lastQuote.buyAmount
        : ((BigInt(snap.buyAmountRaw) * BigInt(Math.round(amountUsd))) / 100n).toString();
      const rawFee = isLive && lastQuote?.feeAmount
        ? lastQuote.feeAmount
        : ((BigInt(snap.feeAmountRaw) * BigInt(Math.round(amountUsd))) / 100n).toString();
      const adjusted = computeCowNetBuyAmount(rawBuy, bps);
      const appData = buildCowAppData(bps, safeRecipient);

      setKvRows([
        ["Network / Pair", `${chainKey.toUpperCase()} (${route.chainId}) · USDC → WETH`],
        ["Quoted buyAmount (raw)", `${formatUnits(adjusted.quotedBuyAmount, 18, 6)} WETH`],
        [`Partner Fee (${bps} bps)`, `${formatUnits(adjusted.partnerFeeBuyToken, 18, 6)} WETH`],
        ["Signed Min buyAmount", `${formatUnits(adjusted.netBuyAmountToSign, 18, 6)} WETH`],
        ["Network Gas Fee", `$${formatUnits(rawFee, 6, 4)} USDC`],
        ["Protocol Fee", `${lastQuote?.protocolFeeBps ?? snap.protocolFeeBps} bps`]
      ]);

      el("payloadPreview").textContent = JSON.stringify({
        endpoint: `POST ${route.endpoint}`,
        body: {
          sellToken: route.sellToken,
          buyToken: route.buyToken,
          from: "0x0000000000000000000000000000000000000001",
          sellAmountBeforeFee: String(Math.round(amountUsd * 1e6)),
          kind: "sell",
          appData: JSON.stringify(appData)
        },
        frontendAdjustment: adjusted
      }, null, 2);
    }
    renderRevenue();
  };

  async function fetchLiveQuote() {
    const btn = el("fetchQuoteBtn");
    btn.disabled = true;
    btn.textContent = "Fetching live quote...";
    const amountUsd = Math.max(1, Number(el("amountInput").value) || 100);
    const bps = Number(el("feeBpsRange").value);
    const recipient = isValidAddress(el("recipientInput").value)
      ? el("recipientInput").value.trim()
      : "0x0000000000000000000000000000000000000002";

    try {
      if (activeRail === "debridge") {
        const url = new URL("https://dln.debridge.finance/v1.0/dln/order/quote");
        url.searchParams.set("srcChainId", "8453");
        url.searchParams.set("srcChainTokenIn", DEBRIDGE_USDC_BASE);
        url.searchParams.set("srcChainTokenInAmount", String(Math.round(amountUsd * 1e6)));
        url.searchParams.set("dstChainId", "42161");
        url.searchParams.set("dstChainTokenOut", DEBRIDGE_USDC_ARB);
        url.searchParams.set("dstChainTokenOutAmount", "auto");
        url.searchParams.set("affiliateFeePercent", (bps / 100).toFixed(2));
        const res = await fetch(url.toString());
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        const details = data?.estimation?.costsDetails || [];
        const pFee = details.find((d) => d.type === "DlnProtocolFee")?.payload?.feeAmount || "0";
        const aFee = details.find((d) => d.type === "AffiliateFee")?.payload?.feeAmount || "0";
        const taker = details.find((d) => d.type === "TakerMargin")?.payload?.feeAmount || "0";
        const opExp = details.find((d) => d.type === "EstimatedOperatingExpenses")?.payload?.feeAmount || "0";
        lastQuote = {
          dstOutStr: formatUnits(data?.estimation?.dstChainTokenOut?.amount || "0", 6, 4),
          protocolFeeUsd: Number(pFee) / 1e6,
          affiliateFeeUsd: Number(aFee) / 1e6,
          takerAndGasUsd: (Number(taker) + Number(opExp)) / 1e6,
          delaySec: data?.order?.approximateFulfillmentDelay ?? 1
        };
        renderSnapshotOrQuote(true);
      } else {
        const chainKey = el("cowChain").value;
        const route = COW_ROUTES[chainKey];
        const appData = buildCowAppData(bps, recipient);
        const res = await fetch(route.endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sellToken: route.sellToken,
            buyToken: route.buyToken,
            from: "0x0000000000000000000000000000000000000001",
            sellAmountBeforeFee: String(Math.round(amountUsd * 1e6)),
            kind: "sell",
            appData: JSON.stringify(appData)
          })
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        lastQuote = {
          buyAmount: data?.quote?.buyAmount,
          feeAmount: data?.quote?.feeAmount,
          protocolFeeBps: data?.protocolFeeBps || "2"
        };
        renderSnapshotOrQuote(true);
      }
    } catch {
      lastQuote = null;
      renderSnapshotOrQuote(false);
    } finally {
      btn.disabled = false;
      btn.textContent = "Fetch Live Quote (with Verified Fallback)";
    }
  }

  el("tabDebridge").addEventListener("click", () => { activeRail = "debridge"; lastQuote = null; updateRailUI(); });
  el("tabCow").addEventListener("click", () => { activeRail = "cow"; lastQuote = null; updateRailUI(); });
  el("feeBpsRange").addEventListener("input", () => renderSnapshotOrQuote(lastDataMode === "live" && activeRail === "cow"));
  el("amountInput").addEventListener("input", () => renderSnapshotOrQuote(false));
  el("cowChain").addEventListener("change", () => { lastQuote = null; renderSnapshotOrQuote(false); });
  el("recipientInput").addEventListener("input", () => renderSnapshotOrQuote(lastDataMode === "live"));
  el("volumeInput").addEventListener("input", renderRevenue);
  el("brandNameInput").addEventListener("input", (e) => {
    el("brandTitle").textContent = e.target.value.trim() || "Your Wallet / Bot Swap";
  });
  el("accentSelect").addEventListener("change", (e) => {
    document.documentElement.style.setProperty("--accent", e.target.value);
  });
  el("fetchQuoteBtn").addEventListener("click", fetchLiveQuote);
  el("copyPayloadBtn").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(el("payloadPreview").textContent);
      el("copyPayloadBtn").textContent = "Copied!";
      setTimeout(() => { el("copyPayloadBtn").textContent = "Copy JSON"; }, 1200);
    } catch {
      el("copyPayloadBtn").textContent = "Select & Copy";
    }
  });

  updateRailUI();
}

if (typeof document !== "undefined") {
  initUI();
}
