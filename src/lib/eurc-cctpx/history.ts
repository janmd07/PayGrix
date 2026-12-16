import type { BridgeTransfer } from "../../components/bridge/transfer-history";
import { EURC_ASSET_SYMBOL, type EurcChainKey } from "./config";
import type { BridgeResult } from "@circle-fin/bridge-kit";

export interface EurcBridgeTransferRecord {
  id: string;
  asset: "EURC";
  protocol: "CCTPX";
  sourceChain: EurcChainKey;
  destinationChain: EurcChainKey;
  amount: string;
  senderAddress: string;
  recipientAddress: string;
  tokenId: `0x${string}`;
  approveTxHash?: string;
  sourceTxHash: string;
  destinationTxHash?: string;
  forwardState?: string;
  feeAmount: string;
  feeToken: string;
  status: "Pending" | "Completed" | "Failed";
  supportsRetry: boolean;
  hasOutstandingTransfer: boolean;
  error?: string;
  timestamp: string;
  rawResult?: BridgeResult<string>;
}

const EURC_STORAGE_PREFIX = "paygrix_eurc_bridge_transfers_";

/**
 * Serializes objects safely even when nested payloads include BigInt values.
 */
export function safeJsonStringify(value: unknown): string {
  return JSON.stringify(value, (_key, item) =>
    typeof item === "bigint" ? item.toString() : item
  );
}

export function getEurcStorageKey(walletAddress: string): string {
  return `${EURC_STORAGE_PREFIX}${walletAddress.toLowerCase()}`;
}

/**
 * Resolves transfer asset symbol cleanly; legacy transfers without token/asset default to USDC.
 */
export function resolveBridgeTransferAsset(
  transfer: Pick<BridgeTransfer, "token" | "asset">
): "USDC" | "EURC" {
  if (transfer.token === "EURC" || transfer.asset === "EURC") {
    return "EURC";
  }
  return "USDC";
}

/**
 * Syncs an EURC CCTPx transfer into localStorage['bridge_transfers'] while preserving
 * existing USDC and legacy records untouched.
 */
export function syncEurcTransferToUniversalHistory(
  record: EurcBridgeTransferRecord,
  walletAddress?: string
): void {
  if (typeof window === "undefined" || !window.localStorage) return;
  const owner = (walletAddress || record.senderAddress || "").trim();
  const sHash = record.sourceTxHash;
  const transferId = record.id || sHash;
  if (!transferId && !sHash) return;

  try {
    const raw = localStorage.getItem("bridge_transfers");
    const existingList: BridgeTransfer[] = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(existingList)) return;

    const existingIdx = existingList.findIndex((item) => {
      if (transferId && item.id && item.id.toLowerCase() === transferId.toLowerCase()) {
        return true;
      }
      if (sHash) {
        const itemSrc = item.sourceTxHash || item.sourceTx;
        if (itemSrc && itemSrc.toLowerCase() === sHash.toLowerCase()) {
          return true;
        }
      }
      return false;
    });

    const destHash =
      record.destinationTxHash &&
      (!sHash || record.destinationTxHash.toLowerCase() !== sHash.toLowerCase())
        ? record.destinationTxHash
        : undefined;

    const statusMapped: "Completed" | "Pending" | "Failed" =
      record.status === "Completed"
        ? "Completed"
        : record.status === "Failed"
        ? "Failed"
        : "Pending";

    const nextEntry: BridgeTransfer = {
      id: transferId,
      fromChain: record.sourceChain,
      toChain: record.destinationChain,
      amount: record.amount,
      token: EURC_ASSET_SYMBOL,
      asset: EURC_ASSET_SYMBOL,
      protocol: "CCTPX",
      feeAmount: record.feeAmount,
      feeToken: record.feeToken,
      status: statusMapped,
      date: record.timestamp,
      sourceTx: sHash,
      sourceTxHash: sHash,
      destTx: destHash,
      destinationTxHash: destHash,
      walletAddress: owner || undefined,
      userAddress: owner || undefined,
    };

    if (existingIdx !== -1) {
      const existing = existingList[existingIdx];
      if (resolveBridgeTransferAsset(existing) !== "EURC") {
        return;
      }
      existingList[existingIdx] = {
        ...existing,
        ...nextEntry,
        destTx: nextEntry.destTx || existing.destTx,
        destinationTxHash: nextEntry.destinationTxHash || existing.destinationTxHash,
        status:
          existing.status === "Completed" || nextEntry.status === "Completed"
            ? "Completed"
            : nextEntry.status,
      };
    } else {
      existingList.unshift(nextEntry);
    }

    localStorage.setItem(
      "bridge_transfers",
      safeJsonStringify(existingList.slice(0, 100))
    );
    window.dispatchEvent(new Event("paygrix_bridge_history_updated"));
  } catch (err) {
    console.error("Failed to sync EURC transfer to universal history:", err);
  }
}

export function loadEurcTransfersForWallet(walletAddress: string): EurcBridgeTransferRecord[] {
  if (typeof window === "undefined" || !window.localStorage || !walletAddress) return [];
  try {
    const raw = localStorage.getItem(getEurcStorageKey(walletAddress));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as EurcBridgeTransferRecord[]) : [];
  } catch {
    return [];
  }
}

export function saveEurcTransfersForWallet(
  walletAddress: string,
  records: EurcBridgeTransferRecord[]
): void {
  if (typeof window === "undefined" || !window.localStorage || !walletAddress) return;
  try {
    localStorage.setItem(
      getEurcStorageKey(walletAddress),
      safeJsonStringify(records.slice(0, 50))
    );
  } catch (err) {
    console.error("Failed to persist EURC transfers:", err);
  }
}
