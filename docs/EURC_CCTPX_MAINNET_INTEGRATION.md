# EURC Mainnet Bridge — Circle CCTPx Integration

## Overview & Final Architecture

PayGrix supports non-custodial EURC bridging across **Arc Mainnet (`chainId: 5042`, CCTP domain `26`)** and **Base Mainnet (`chainId: 8453`, CCTP domain `6`)** using Circle's **CCTPx (`CrossChainTokenService`)** protocol via the official Circle SDK.

The integration is strictly isolated from PayGrix's production USDC bridge (`src/hooks/use-mainnet-bridge.ts`, `src/config/cctp-mainnet.ts`, `src/lib/cctp-mainnet-engine.ts`, `src/components/bridge/mainnet-bridge-form.tsx`) and Swap infrastructure.

### Module Structure

- [src/lib/eurc-cctpx/config.ts](file:///d:/arc-payout/src/lib/eurc-cctpx/config.ts) — Arc (`5042` / domain `26` / `0xbEf5f6d51CB62b58e6A8f77868681825C6fe21c1`) and Base (`8453` / domain `6` / `0x60a3E35Cc302bFA44Cb288Bc5a4F316Fdb1adb42`) EURC chain mappings referencing `@circle-fin/bridge-kit` `Arc` and `Base` chain definitions, plus `DISALLOWED_USDC_TOKEN_MESSENGER`.
- [src/lib/eurc-cctpx/registry.ts](file:///d:/arc-payout/src/lib/eurc-cctpx/registry.ts) — Dynamic production registry lookup (`createCCTPXTokenRegistryFetcher` against `https://iris-api.circle.com/v2/cctpx/tokens`). Distinguishes registry unavailability (`unavailable`, `retryable: true`) from definitive unsupported/disabled routes (`unsupported`), and enforces TokenManager spender invariants.
- [src/lib/eurc-cctpx/service.ts](file:///d:/arc-payout/src/lib/eurc-cctpx/service.ts) — Strict 6-decimal `bigint` amount parsing (`parseEurcAmountStrict`), `QuoteEnvelope` schema and expiry validation (`validateQuoteEnvelopeForExecution`), wallet context/network verification (`verifyConnectedWalletContext`), browser `ViemAdapter` creation (`createBrowserEurcAdapter`), live estimation (`estimateEurcBridge`), execution (`executeEurcBridge`), read-only IRIS/receipt reconciliation (`reconcileEurcTransferStatus`), and recovery (`retryEurcBridge`).
- [src/lib/eurc-cctpx/history.ts](file:///d:/arc-payout/src/lib/eurc-cctpx/history.ts) — Asset-aware BigInt-safe `localStorage` persistence (`safeJsonStringify`, `paygrix_eurc_bridge_transfers_<wallet>`) and universal `bridge_transfers` sync (`syncEurcTransferToUniversalHistory`, `resolveBridgeTransferAsset`). Preserves existing USDC records and defaults legacy records without `token`/`asset` to `USDC`.
- [src/hooks/use-eurc-bridge.ts](file:///d:/arc-payout/src/hooks/use-eurc-bridge.ts) — React hook wrapping balance reads, debounced quote updates, quote expiry countdown, duplicate submission locking, safe network switching, real-time step streaming, mount auto-reconciliation, `Check Status` (`checkPendingEurcTransferStatus`), and retry state.
- [src/components/bridge/eurc-bridge-form.tsx](file:///d:/arc-payout/src/components/bridge/eurc-bridge-form.tsx) — Dedicated EURC CCTPx UI card matching PayGrix's visual design.
- [src/app/bridge/page.tsx](file:///d:/arc-payout/src/app/bridge/page.tsx) & [src/components/bridge/transfer-history.tsx](file:///d:/arc-payout/src/components/bridge/transfer-history.tsx) — Asset switcher (`USDC` CCTP V2 default vs `EURC` CCTPx) and asset-aware Transfer History rendering with optional fee line.

---

## Circle SDK Versions & Security Advisory Notes

Exact pinned dependencies in [package.json](file:///d:/arc-payout/package.json):

| Package | Version | Role |
|---|---|---|
| `@circle-fin/app-kit` | `1.24.1` | Circle App Kit compatibility bundle |
| `@circle-fin/bridge-kit` | `1.17.6` | `BridgeKit`, `Arc` / `Base` chain definitions, event & retry orchestration |
| `@circle-fin/provider-cctpx` | `1.0.12` | `CCTPXBridgingProvider`, `createCCTPXTokenRegistryFetcher`, `isQuoteFresh`, `QuoteEnvelope` |
| `@circle-fin/adapter-viem-v2` | `1.20.6` | `createViemAdapterFromProvider` bound to wagmi EIP-1193 wallet & resilient public RPC clients |

Installed peer satisfaction: `viem@2.52.2` satisfies `@circle-fin/adapter-viem-v2`'s `viem: '^2.30.0'` peer requirement.

**Dependency Audit Note:** `npm audit --omit=dev` flags transitive advisories inside Circle's published dependency graph (notably `zod <4.6.6` advisory `GHSA-mrhx-c7xc-m3w5`, plus transitive `@solana/web3.js` / `@coral-xyz/anchor` / `@ethersproject/abi` packages pulled by `@circle-fin/*`). `npm audit fix` was intentionally not run because `fixAvailable` would downgrade `@circle-fin/app-kit` to `1.0.0`, breaking CCTPx support. Review upstream Circle SDK releases periodically for patched `zod` versions.

---

## Live Production Registry & Supported Routes

Verified read-only against Circle's live production registry (`https://iris-api.circle.com/v2/cctpx/tokens`) and `CCTPXBridgingProvider`:

- **Token:** `EURC` (`Euro Coin`), `6` decimals, resolved dynamically at runtime (`tokenId = 0x6ca9e29fa53becc29becaf4a90b9ca7a995ad4d2234880da13ca38c657fb241c`).
- **Arc Mainnet (Domain `26`, Chain ID `5042`):**
  - Token contract: `0xbEf5f6d51CB62b58e6A8f77868681825C6fe21c1`
  - Registry `enabled`: `true`
  - Resolved `tokenManagerAddress`: `0x8c27579e24f9f19d96724e19fc059dacd1469e10`
- **Base Mainnet (Domain `6`, Chain ID `8453`):**
  - Token contract: `0x60a3E35Cc302bFA44Cb288Bc5a4F316Fdb1adb42`
  - Registry `enabled`: `true`
  - Resolved `tokenManagerAddress`: `0x8c27579e24f9f19d96724e19fc059dacd1469e10`
- **Bidirectional Support Confirmed:**
  - `Arc Mainnet → Base Mainnet` (`FAST` & `SLOW`): Supported (`true`)
  - `Base Mainnet → Arc Mainnet` (`FAST` & `SLOW`): Supported (`true`)
- Any disabled deployment, registry token/decimals mismatch, or non-Arc/Base chain pair resolves to `unsupported`; any network/HTTP error reading IRIS resolves to `unavailable` (`retryable: true`).

---

## TokenManager Approval, Fee & Quote Handling

- **TokenManager Spender Validation:** `validateEurcTokenManagerSpender()` verifies the dynamically resolved registry `tokenManagerAddress` is a valid non-zero EVM address, is not the EURC contract itself, and is never the legacy USDC `TokenMessengerV2` (`0x28b5a0e9C621a5BadaA536219b3a228C8168cf5d`).
- **Quote Fetching & Expiry:** Before bridging, `estimateEurcBridge()` invokes `BridgeKit.estimate()` with `token: "EURC"`, `TransferSpeed.FAST`, and forwarder destination (`useForwarder: true`), which fetches a server-signed `QuoteEnvelope` (`POST /v2/quote/cctpx/{tokenId}/{sourceDomain}/{destinationDomain}`), applies Circle's fast-burn allowance check, and returns `expiresAt` (`TIMESTAMP` mode).
- **Source-Chain Fee Payment:** Both Arc → Base and Base → Arc production quotes currently return `feeToken = 0x0000000000000000000000000000000000000000` (native currency paid via `msg.value`, `18` decimals):
  - **Arc Mainnet → Base Mainnet:** Quoted fee is paid in Arc native **USDC** (18-decimal gas ledger).
  - **Base Mainnet → Arc Mainnet:** Quoted fee is paid in Base native **ETH** (18 decimals).
  - Transferred EURC output remains 1:1 (6 decimals) when `feeToken` is native currency; preflight explicitly verifies both EURC `balanceOf` and native `feeTotalAtomic` (or ERC-20 `feeToken` balance if non-native).
- **Expiry Enforcement:** Quotes auto-clear on input changes, display a live countdown in the UI, and are validated via `isQuoteFresh()` in `executeEurcBridge()` prior to wallet submission.

---

## Transaction Lifecycle & Recovery

`executeEurcBridge()` sets `batchTransactions: false` to keep sequential `approve` → `crossChainTransfer` prompts so every transfer records a concrete source transaction hash for Explorer verification, Transfer History, and Circle SDK recovery:

1. **`approving` / `approvingFee`:** ERC-20 approval to the registry-resolved `tokenManagerAddress` (plus fee approval if non-native `feeToken`).
2. **`transferring`:** `CrossChainTokenService.crossChainTransfer` call on source chain; emits `sourceTxHash` and records a `Pending` `EURC` entry in `localStorage` immediately.
3. **`attesting`:** Polls Circle IRIS `/v2/messages/{sourceDomain}` for signed attestation (`fetchAttestation`).
4. **`forwarding` / `complete`:** Polls destination relayer delivery (`forwardState`: `PENDING` → `SENT` → `CONFIRMED` / `COMPLETE`) and persists `destinationTxHash` when returned.
5. **Reload Reconciliation & Recovery:** Interrupted `Pending` transfers reconcile automatically on mount and on demand via **Check Status** (`reconcileEurcTransferStatus` — read-only source receipt + IRIS `/v2/messages/{domain}?transactionHash={hash}`, working even without `rawResult`). Missing IRIS records or transient outages preserve `Pending` + `hasOutstandingTransfer: true`; only confirmed `COMPLETE`/`CONFIRMED` + `forwardTxHash`, `forwardState: "FAILED"`, or reverted source receipts clear the lock. `retryEurcBridge()` (`BridgeKit.retry`) resumes attested/forward polling when `rawResult` is present.

---

## Environment Variables

No new environment variables are required for EURC CCTPx bridging (IRIS production host `https://iris-api.circle.com` and Arc/Base RPC configurations are reused cleanly). Existing application environment variables (including `NEXT_PUBLIC_ARC_MAINNET_PAYROLL_ADDRESS` on Vercel) remain untouched.

---

## Testing & Build Verification

- **EURC CCTPx Suite (`npx ts-node -O '{"module":"commonjs"}' scripts/test-eurc-cctpx-bridge.ts`):** `16 passed, 0 failed` (covering metadata & 6-decimal bigint precision, Arc ↔ Base route resolution, unsupported routes, unavailable registry, TokenManager/wrong-spender guards, wrong network / account change / disconnect, insufficient EURC & native fee balances, quote expiry, wallet rejection, full mocked lifecycle & retry, reload recovery without `rawResult`, IRIS empty/outage/hashless-pending safety, reverted/failed unlock, BigInt-safe JSON persistence, Transfer History `EURC` vs legacy `USDC`, and live Circle IRIS registry verification).
- **TypeScript (`npx tsc --noEmit`), ESLint (`npx eslint src scripts/test-eurc-cctpx-bridge.ts`), & Next.js Build (`npm run build`):** All pass with `0` errors (`21/21` static pages generated; 1 pre-existing `@next/next/no-img-element` warning in [swap-form.tsx](file:///d:/arc-payout/src/components/bridge/swap-form.tsx)).

---

## Known Limitations & Release Checklist

1. **Circle Relayer Dependency:** CCTPx `CrossChainTokenService` transfers rely on Circle forwarding (`useForwarder: true`), so destination delivery speed depends on IRIS attestation and relayer availability.
2. **Real-Money Execution Not Run in Automated Tests:** All end-to-end execution lifecycle tests use mocked adapters/providers and read-only IRIS registry/quote calls; perform one small manual wallet transfer on Preview (`Arc Mainnet ↔ Base Mainnet`) before releasing to Production (`main`).
3. **Pre-existing Legacy Test Scripts:** Unmodified legacy regression scripts targeting earlier repository baselines (`test-swap-regression.ts`, `test-base-swap-regression.ts`, `test-mainnet-cctp-pipeline.ts`, `test-arc-base-rpc-resilience.ts`, `test-mainnet-history-live-sync.ts`, and `test-mainnet-bridge-history-sync.ts` lockfile diff check) contain pre-existing baseline assertions and were left untouched per repository isolation rules.
