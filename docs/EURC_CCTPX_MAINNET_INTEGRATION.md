# EURC Mainnet Bridge — CCTPx Integration Plan

## Scope

Add EURC transfers in both directions between Arc Mainnet (Chain ID 5042, CCTP domain 26) and Base Mainnet (Chain ID 8453, CCTP domain 6).

The existing USDC bridge is production functionality and must remain unchanged. EURC must use Circle CCTPx through CrossChainTokenService, not the existing USDC TokenMessengerV2 `depositForBurn` path.

## Repository findings (main baseline)

- `src/config/bridge-assets.ts` already declares `BridgeAsset = "USDC" | "EURC"` and EURC display metadata.
- `src/config/cctp-mainnet.ts` configures the existing USDC CCTPv2 contracts and routes.
- `src/hooks/use-mainnet-bridge.ts` is a USDC-specific implementation: it reads `nativeUsdc`, approves the TokenMessengerV2, encodes `depositForBurn`, and stores history entries as USDC.
- `src/components/bridge/mainnet-bridge-form.tsx` currently renders USDC-specific labels, token icon, balance display, and submits through `useMainnetBridge`.
- `@circle-fin/app-kit` is currently 1.7.0, with nested `@circle-fin/bridge-kit` 1.10.2. The installed App Kit is below the documented CCTPx browser minimum (1.15.2), and the installed dependency graph does not include `@circle-fin/provider-cctpx`. Do not add a hand-written CCTPx transaction implementation to work around this.

## Required architecture

1. Preserve `useMainnetBridge` and its CCTPv2/USDC path without behavioural changes.
2. Add an isolated EURC integration using Circle App Kit >= 1.15.2 (browser CCTPx support) and a compatible Viem adapter release. Pin the exact versions and regenerate the lockfile together; do not update unrelated packages.
3. Resolve the EURC token ID and chain deployments from Circle's production CCTPx token registry at runtime. Do not hardcode a token ID copied from a testnet example.
4. Confirm the registry advertises EURC on both Arc domain 26 and Base domain 6 before enabling the route. A network/registry failure must be reported as unavailable, not as a definitive unsupported route.
5. Use the EURC token manager as the ERC-20 approval spender. Never approve the USDC TokenMessengerV2 for EURC.
6. Use Circle's signed CCTPx fee quote and source-chain fee payment. Do not reuse the USDC forwarding-fee calculation or custom-fee logic for EURC.
7. Keep history asset-aware. Legacy records without an asset/token field must continue to resolve to USDC.
8. Keep separate source/destination token balance reads and validate token decimals (EURC is 6 decimals on the two configured mainnet token contracts).
9. Add mocked/unit tests for route availability, wrong chain/domain/token ID/spender, quote expiry, and history migration. Run the existing USDC regression suite and build.
10. Do not send real mainnet transactions as part of development or automated tests.

## SDK compatibility gates

- Circle's current guidance requires App Kit >= 1.15.2 for browser CCTPx usage (or Bridge Kit >= 1.15.1). The current App Kit 1.7.0 is not sufficient.
- EURC is a known CCTPx symbol. Pass the exact case-sensitive symbol `EURC` to the kit; do not hardcode a token ID.
- Use the existing wagmi-connected EIP-1193 wallet via Circle's Viem provider adapter. Never introduce a private key or server-side signer for the user's browser wallet.
- Before implementation, inspect the exact installed-version API and type definitions after upgrading. Do not assume older adapter APIs are compatible with the new kit.
- The Arc/Base EURC route must be confirmed by the live CCTPx registry at runtime in both directions; handle registry unavailability separately from an unsupported route.

## Official references reviewed

- Circle CCTPx provider: https://www.npmjs.com/package/@circle-fin/provider-cctpx
- Circle Bridge Kit API and CCTPx token routing: https://www.npmjs.com/package/@circle-fin/bridge-kit
- Circle's browser SDK version requirements and EURC route guidance: https://www.skills.sh/circlefin/skills/bridge-tokens
- Circle Bridge Kit: https://www.npmjs.com/package/@circle-fin/bridge-kit
- Circle CCTP / CCTPx overview: https://www.circle.com/cross-chain-transfer-protocol
- Circle EURC: https://www.circle.com/eurc
- Arc interoperability overview: https://www.arc.io/interop

## Release gate

Do not expose or enable EURC transfers in production until the production CCTPx registry confirms the exact Arc ↔ Base EURC route, the SDK dependency and lockfile are updated reproducibly, both directions pass mocked integration tests, and the deployment build succeeds. The USDC bridge remains the default and must pass its existing regression checks.
