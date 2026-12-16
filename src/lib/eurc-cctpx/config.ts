import { Arc, Base, type ChainDefinition } from "@circle-fin/bridge-kit";

export type EurcChainKey = "Arc Mainnet" | "Base Mainnet";

export interface EurcChainConfig {
  name: EurcChainKey;
  chainId: number;
  domain: number;
  eurcAddress: `0x${string}`;
  decimals: 6;
  explorerUrl: string;
  gasToken: "USDC" | "ETH";
  rpcUrl: string;
  sdkChain: ChainDefinition;
}

export const CIRCLE_IRIS_CCTPX_BASE_URL = "https://iris-api.circle.com" as const;

export const EURC_ASSET_SYMBOL = "EURC" as const;
export const EURC_ASSET_DECIMALS = 6 as const;
export const EURC_MIN_AMOUNT_DECIMAL = "0.01" as const;
export const EURC_MIN_AMOUNT_ATOMIC = BigInt(10_000); // 0.01 EURC at 6 decimals

/**
 * Legacy USDC CCTP V2 TokenMessengerV2 contract.
 * Security invariant: must NEVER be accepted as an ERC-20 approval spender for EURC.
 */
export const DISALLOWED_USDC_TOKEN_MESSENGER =
  "0x28b5a0e9C621a5BadaA536219b3a228C8168cf5d" as const;

export const EURC_MAINNET_CHAINS: Record<EurcChainKey, EurcChainConfig> = {
  "Arc Mainnet": {
    name: "Arc Mainnet",
    chainId: 5042,
    domain: 26,
    eurcAddress: "0xbEf5f6d51CB62b58e6A8f77868681825C6fe21c1",
    decimals: 6,
    explorerUrl: "https://explorer.arc.io",
    gasToken: "USDC",
    rpcUrl: "https://rpc.mainnet.arc.io",
    sdkChain: Arc,
  },
  "Base Mainnet": {
    name: "Base Mainnet",
    chainId: 8453,
    domain: 6,
    eurcAddress: "0x60a3E35Cc302bFA44Cb288Bc5a4F316Fdb1adb42",
    decimals: 6,
    explorerUrl: "https://basescan.org",
    gasToken: "ETH",
    rpcUrl: "https://mainnet.base.org",
    sdkChain: Base,
  },
};

export function isEurcSupportedChainKey(chain: string): chain is EurcChainKey {
  return chain === "Arc Mainnet" || chain === "Base Mainnet";
}

export function isEurcChainPairValid(sourceChain: string, destinationChain: string): boolean {
  if (!isEurcSupportedChainKey(sourceChain) || !isEurcSupportedChainKey(destinationChain)) {
    return false;
  }
  return sourceChain !== destinationChain;
}

export function getEurcChainByDomain(domain: number): EurcChainConfig | undefined {
  if (domain === EURC_MAINNET_CHAINS["Arc Mainnet"].domain) {
    return EURC_MAINNET_CHAINS["Arc Mainnet"];
  }
  if (domain === EURC_MAINNET_CHAINS["Base Mainnet"].domain) {
    return EURC_MAINNET_CHAINS["Base Mainnet"];
  }
  return undefined;
}
