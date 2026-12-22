# White-Label deBridge DLN + CoW Protocol Affiliate Swap Widget

Zero-dependency, pure HTML/CSS/JS prototype built for **small wallets, Telegram bots, and Web3 apps** that want to ship cross-chain swaps + MEV-protected same-chain swaps with clean, auditable affiliate fee routing — without custody, backend servers, or vendor SDK bloat.

> **Integration Service**
> - **Fixed Scope Setup:** **$1,500–$4,000** (white-label UI, wallet/TG Mini App wiring, fee-multisig verification, live smoke tests)
> - **Delivery Window:** **48 hours – 5 days**
> - **Settlement:** USDC multisig (or agreed milestone escrow)
> - **Contact:** [klintworthbowthorpe.xyz](https://klintworthbowthorpe.xyz) · `hello@klintworthbowthorpe.cv`

---

## Why Dual-Rail Routing?

| Feature | deBridge DLN (`cross-chain`) | CoW Protocol (`MEV-protected`) |
| :--- | :--- | :--- |
| **API Key / KYC** | None required for quoting (`HTTP 200` verified) | None required for quoting (`HTTP 200` verified) |
| **Affiliate Fee Parameter** | `affiliateFeePercent` (query param, e.g. `0.5` = 50 bps) | `appData.metadata.partnerFee` (`v1.0.0` schema) |
| **Fee Cap** | Up to **1,000 bps (10%)** | `volumeBps` / `maxVolumeBps` capped at **100 bps (1%)** |
| **Protocol Fee Observed (2026-12-22)** | `4 bps` (`$0.04` on `$100` Base→Arb USDC) | `2 bps` (`protocolFeeBps: "2"`) |
| **Quote Response Behavior** | Returns exact `AffiliateFee` inside `costsDetails` | **Does NOT deduct `volumeBps` inside `/quote`!** |
| **Payout Mechanics** | Automatic on-chain to `affiliateFeeRecipient` on EVM chains (Solana requires claim) | Settled periodically (weekly) by CoW Protocol |

## Critical Integrator Gotcha (CoW `partnerFee`)

Verified live against `POST https://api.cow.fi/base/api/v1/quote` and `mainnet/api/v1/quote` (`2026-12-22`) plus `cowprotocol/app-data` schema `partnerFee/v1.0.0.json`:

1. Passing `appData: {"version":"1.3.0","metadata":{"partnerFee":{"volumeBps":50,"recipient":"0x..."}}}` returns `verified: true` and a deterministic `appDataHash`.
2. **However, `quote.buyAmount` is NOT reduced by `volumeBps` in the `/quote` response.** If you sign the raw `buyAmount`, your user receives the unadjusted amount and partner fee accounting fails or under-pays.
3. For a `sell` order, the frontend **must deduct `volumeBps`** from `buyAmount` (exact `BigInt` helper included in `app.js`) before presenting the minimum received amount and building the EIP-712 order signature.

## Files

- `index.html` — Interactive white-label demo page (live API fetch + verified `2026-12-22` offline snapshot fallback)
- `styles.css` — Responsive dark fintech UI (zero external font/CDN dependencies)
- `app.js` — Live quote caller, BigInt fee math, `appData` JSON builder, white-label theme switcher, monthly revenue calculator
- `config.example.json` — Clean configuration template (placeholder recipient only, zero private keys)
- `scripts/validate.mjs` — Zero-dependency automated check (`npm test`)

## Local Verification

```bash
npm test
```

Open `index.html` directly in any browser (or serve statically via `python3 -m http.server 8080`). No `npm install`, no bundler, no API key required.

## Safety & Scope Notice

- Read-only quote & config demo only. **Never embeds private keys, never triggers wallet signatures, never broadcasts transactions.**
- Placeholder recipient `0x0000000000000000000000000000000000000002` must be replaced with your verified multisig address prior to production rollout.
- Live browser `fetch()` availability depends on target API CORS policy and rate limits; when offline or blocked, the demo falls back to the recorded `2026-12-22` live API snapshots clearly labeled as snapshot data.
