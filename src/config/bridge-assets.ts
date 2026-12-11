export type BridgeAsset = "USDC" | "EURC";

export interface BridgeAssetConfig {
  symbol: BridgeAsset;
  name: string;
  decimals: number;
  icon: string;
  supportedChains: string[];
}

// Production Bridge assets are restricted to supported Mainnet networks.
export const BRIDGE_ASSETS: Record<BridgeAsset, BridgeAssetConfig> = {
  USDC: {
    symbol: "USDC",
    name: "USD Coin",
    decimals: 6,
    icon: "/tokens/usdc.png",
    supportedChains: ["Arc Mainnet", "Base Mainnet"],
  },
  EURC: {
    symbol: "EURC",
    name: "EUR Coin",
    decimals: 6,
    icon: "/tokens/eurc.png",
    supportedChains: ["Arc Mainnet", "Base Mainnet"],
  },
};

export const BRIDGE_EXPLORER_URLS: Record<string, string> = {
  "Arc Mainnet": "https://explorer.arc.io",
  "Base Mainnet": "https://basescan.org",
};

export function getBridgeExplorerUrl(chain: string): string {
  return BRIDGE_EXPLORER_URLS[chain] || "https://explorer.arc.io";
}

export function getBridgeExplorerTxUrl(chain: string, txHash: string): string {
  return `${getBridgeExplorerUrl(chain)}/tx/${txHash}`;
}

export function getCctpDomain(chain: string): number | undefined {
  if (chain === "Base Mainnet" || chain === "Base") return 6;
  if (chain === "Arc Mainnet" || chain === "Arc") return 26;
  return undefined;
}
