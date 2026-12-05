import { isAddress, zeroAddress } from "viem";
import { ARC_MAINNET_CONFIG, ARC_MAINNET_TOKENS } from "@/config/arc-mainnet";

export const ARC_MAINNET_PAYROLL_CHAIN_ID = ARC_MAINNET_CONFIG.chainId; // 5042
export const ARC_MAINNET_PAYROLL_CHAIN_NAME = ARC_MAINNET_CONFIG.name; // "Arc Mainnet"
export const ARC_MAINNET_PAYROLL_RPC_URL = ARC_MAINNET_CONFIG.rpcUrl; // "https://rpc.mainnet.arc.io"
export const ARC_MAINNET_PAYROLL_EXPLORER_URL = ARC_MAINNET_CONFIG.explorerUrl; // "https://explorer.arc.io"
export const ARC_MAINNET_PAYROLL_USDC_ADDRESS = ARC_MAINNET_TOKENS.USDC.address; // "0x3600000000000000000000000000000000000000"

/**
 * Deployed ArcPayroll contract address on Arc Mainnet (Chain ID 5042).
 * Set via NEXT_PUBLIC_ARC_MAINNET_PAYROLL_ADDRESS once deployed and verified.
 */
export const ARC_MAINNET_PAYROLL_CONTRACT_ADDRESS = (
  process.env.NEXT_PUBLIC_ARC_MAINNET_PAYROLL_ADDRESS ?? ""
).trim();

export function isValidPayrollContractAddress(addr: string): addr is `0x${string}` {
  return Boolean(addr && isAddress(addr) && addr.toLowerCase() !== zeroAddress);
}

const PLACEHOLDER_CONTRIBUTOR_ADDRESSES = new Set([
  "0x7a8df39c1234567890abcdef1234567890abcdef",
  "0xbc8a892b1234567890abcdef1234567890abcdef",
  "0x4e23761a1234567890abcdef1234567890abcdef",
  "0x9f1a238b1234567890abcdef1234567890abcdef",
]);

export function isPlaceholderContributorAddress(addr?: string | null): boolean {
  if (!addr) return false;
  const lower = addr.trim().toLowerCase();
  return (
    PLACEHOLDER_CONTRIBUTOR_ADDRESSES.has(lower) ||
    lower.endsWith("1234567890abcdef1234567890abcdef")
  );
}

export function isLegacyTestnetBatch(batch: { chainId?: number }): boolean {
  return batch.chainId !== ARC_MAINNET_PAYROLL_CHAIN_ID;
}

export function getPayrollBatchNetworkLabel(batch: {
  chainId?: number;
  network?: string;
}): string {
  if (batch.chainId === ARC_MAINNET_PAYROLL_CHAIN_ID) {
    return "Arc Mainnet";
  }
  if (batch.chainId === 84532) {
    return "Base Sepolia (Testnet)";
  }
  if (batch.chainId === 5042002 || batch.chainId === undefined) {
    return "Arc Testnet (Legacy)";
  }
  return batch.network || `Chain ${batch.chainId}`;
}

export function getPayrollExplorerTxUrl(txHash?: string, chainId?: number): string {
  if (!txHash) return "#";
  if (chainId === ARC_MAINNET_PAYROLL_CHAIN_ID) {
    return `${ARC_MAINNET_PAYROLL_EXPLORER_URL}/tx/${txHash}`;
  }
  if (chainId === 84532) {
    return `https://sepolia.basescan.org/tx/${txHash}`;
  }
  return `https://testnet.arcscan.app/tx/${txHash}`;
}

export function getContributorExplorerAddressUrl(walletAddress: string): string {
  return `${ARC_MAINNET_PAYROLL_EXPLORER_URL}/address/${walletAddress}`;
}
