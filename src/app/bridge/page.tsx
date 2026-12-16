"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { History, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AppShell } from "@/components/layout/app-shell";
import { PageHeader } from "@/components/layout/page-header";
import Image from "next/image";
import { BridgeAsset, BRIDGE_ASSETS, getCctpDomain } from "@/config/bridge-assets";
import { useArcWallet } from "@/components/wallet/use-arc-wallet";
import { TransferHistory, BridgeTransfer } from "@/components/bridge/transfer-history";
import {
  syncMainnetTransferToUniversalHistory,
  MainnetBridgeTransferRecord,
  padAddressToBytes32,
} from "@/hooks/use-mainnet-bridge";
import {
  loadEurcTransfersForWallet,
  syncEurcTransferToUniversalHistory,
} from "@/hooks/use-eurc-bridge";
import { cn } from "@/lib/utils";

import dynamic from "next/dynamic";

const MainnetBridgeForm = dynamic(
  () => import("@/components/bridge/mainnet-bridge-form").then((mod) => mod.MainnetBridgeForm),
  { ssr: false }
);

const EurcBridgeForm = dynamic(
  () => import("@/components/bridge/eurc-bridge-form").then((mod) => mod.EurcBridgeForm),
  { ssr: false }
);

import { arcMainnetPublicClient } from "@/lib/arc-mainnet-client";
import { baseMainnetPublicClient } from "@/lib/base-client";

export default function BridgePage() {
  const [transfers, setTransfers] = useState<BridgeTransfer[]>([]);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [selectedAsset, setSelectedAsset] = useState<BridgeAsset>("USDC");

  const { address, isConnected } = useArcWallet();

  const isSameAddress = (a?: string | null, b?: string | null): boolean => {
    if (!a || !b) return false;
    const cleanA = a.trim();
    const cleanB = b.trim();
    if (cleanA.startsWith("0x") && cleanB.startsWith("0x")) {
      return cleanA.toLowerCase() === cleanB.toLowerCase();
    }
    return cleanA === cleanB || cleanA.toLowerCase() === cleanB.toLowerCase();
  };

  const getBridgeInitiator = (item: BridgeTransfer): string | undefined => {
    return item.walletAddress || item.userAddress || item.sender || item.initiator;
  };

  const isSyncingRef = useRef(false);

  const loadHistory = useCallback(() => {
    if (typeof window === "undefined" || !window.localStorage) return [];

    const hasActiveWallet = Boolean(isConnected && address);

    if (!hasActiveWallet) {
      setTransfers([]);
      return [];
    }

    if (isSyncingRef.current) return [];
    isSyncingRef.current = true;

    try {
      const currentWallet = address;

      const matchesCurrentWallet = (addr?: string | null): boolean => {
        if (!addr) return false;
        return isSameAddress(addr, currentWallet);
      };

      // Load tx owner cache from localStorage to avoid redundant RPC calls
      let ownerCache: Record<string, string> = {};
      try {
        const cached = localStorage.getItem("paygrix_tx_owner_cache");
        if (cached) {
          ownerCache = JSON.parse(cached) || {};
        }
      } catch {
        ownerCache = {};
      }

      // Merge existing wallet-scoped Mainnet transfers into universal history on load/wallet switch
      if (currentWallet) {
        const keysToScan: string[] = [
          `paygrix_mainnet_bridge_transfers_${currentWallet.toLowerCase()}`,
        ];
        try {
          const padded = padAddressToBytes32(currentWallet).toLowerCase();
          const paddedKey = `paygrix_mainnet_bridge_transfers_${padded}`;
          if (!keysToScan.includes(paddedKey)) {
            keysToScan.push(paddedKey);
          }
        } catch {
          // Ignore invalid address formatting for padding
        }

        for (const key of keysToScan) {
          try {
            const mainnetSaved = localStorage.getItem(key);
            if (mainnetSaved) {
              const mainnetList: MainnetBridgeTransferRecord[] = JSON.parse(mainnetSaved);
              if (Array.isArray(mainnetList)) {
                mainnetList.forEach((mRec) => {
                  syncMainnetTransferToUniversalHistory(mRec, currentWallet);
                });
              }
            }
          } catch (err) {
            console.error(`Error syncing mainnet transfers to universal history from ${key}:`, err);
          }
        }

        try {
          const eurcList = loadEurcTransfersForWallet(currentWallet);
          eurcList.forEach((eRec) => {
            syncEurcTransferToUniversalHistory(eRec, currentWallet);
          });
        } catch (err) {
          console.error("Error syncing EURC CCTPx transfers to universal history:", err);
        }
      }

      // 1. Initial synchronous load for bridge transfers
      let allTransfers: BridgeTransfer[] = [];
      try {
        const savedTransfers = localStorage.getItem("bridge_transfers");
        if (savedTransfers) {
          const parsed = JSON.parse(savedTransfers);
          if (Array.isArray(parsed)) {
            let sanitized = false;
            allTransfers = parsed.map((item) => {
              const sHash = item.sourceTxHash || item.sourceTx;
              const dHash = item.destinationTxHash || item.destTx;
              const isCorrupted = Boolean(
                dHash && sHash && dHash.toLowerCase() === sHash.toLowerCase()
              );
              if (isCorrupted) {
                sanitized = true;
              }
              const cleanDest = isCorrupted ? undefined : dHash;
              return {
                ...item,
                sourceTx: sHash,
                sourceTxHash: sHash,
                destTx: cleanDest,
                destinationTxHash: cleanDest,
              };
            });
            if (sanitized) {
              try {
                localStorage.setItem("bridge_transfers", JSON.stringify(allTransfers));
              } catch {}
            }
          }
        }
      } catch (err) {
        console.error("Error parsing saved transfers:", err);
      }

      const initialTransfers = allTransfers.filter((item) => {
        const initiator = getBridgeInitiator(item);
        if (initiator) {
          return matchesCurrentWallet(initiator);
        }
        if (item.sourceTx && ownerCache[item.sourceTx.toLowerCase()]) {
          return matchesCurrentWallet(ownerCache[item.sourceTx.toLowerCase()]);
        }
        return false;
      });
      setTransfers(initialTransfers);
      return allTransfers;
    } finally {
      isSyncingRef.current = false;
    }
  }, [isConnected, address]);

  useEffect(() => {
    let isMounted = true;
    const allTransfers = loadHistory();

    const handleHistoryUpdate = () => {
      if (isMounted) {
        loadHistory();
      }
    };

    const handleStorage = (e: StorageEvent) => {
      if (
        isMounted &&
        (!e.key ||
          e.key === "bridge_transfers" ||
          e.key.startsWith("paygrix_mainnet_bridge_transfers") ||
          e.key.startsWith("paygrix_eurc_bridge_transfers_"))
      ) {
        loadHistory();
      }
    };

    if (typeof window !== "undefined") {
      window.addEventListener("paygrix_bridge_history_updated", handleHistoryUpdate);
      window.addEventListener("storage", handleStorage);
    }

    const currentWallet = address;

    const matchesCurrentWallet = (addr?: string | null): boolean => {
      if (!addr) return false;
      return isSameAddress(addr, currentWallet);
    };

    let ownerCache: Record<string, string> = {};
    try {
      const cached = localStorage.getItem("paygrix_tx_owner_cache");
      if (cached) {
        ownerCache = JSON.parse(cached) || {};
      }
    } catch {
      ownerCache = {};
    }

    // 2. Asynchronously resolve legacy records with missing initiator
    const resolveLegacyRecords = async () => {
      if (!allTransfers || allTransfers.length === 0) return;
      let cacheModified = false;
      let transfersModified = false;

      // Identify bridge items with a hash but no known initiator
      const unresolvedTransfers = allTransfers.filter((item) => {
        const initiator = getBridgeInitiator(item);
        return !initiator && item.sourceTx && !ownerCache[item.sourceTx.toLowerCase()];
      });

      for (const item of unresolvedTransfers) {
        if (!isMounted) return;
        const hash = item.sourceTx!;
        try {
          const client =
            item.fromChain === "Base Mainnet" || item.fromChain === "Base"
              ? baseMainnetPublicClient
              : item.fromChain === "Arc Mainnet" || item.fromChain === "Arc"
                ? arcMainnetPublicClient
                : null;

          // Only resolve transaction ownership against the production networks.
          if (!client) continue;

          const tx = await client.getTransaction({ hash: hash as `0x${string}` });
          if (tx && tx.from) {
            ownerCache[hash.toLowerCase()] = tx.from;
            item.walletAddress = tx.from;
            item.userAddress = tx.from;
            cacheModified = true;
            transfersModified = true;
          }
        } catch {
          // Transaction not found or pruned; do not guess ownership
        }
      }

      // Asynchronously resolve missing destination hashes for CCTP / EURC transfers via Iris
      const pendingDestTransfers = allTransfers.filter((item) => {
        const sHash = item.sourceTxHash || item.sourceTx;
        const dHash = item.destinationTxHash || item.destTx;
        const domain = getCctpDomain(item.fromChain);
        return Boolean(sHash && !dHash && domain !== undefined);
      });

      for (const item of pendingDestTransfers) {
        if (!isMounted) return;
        const sHash = item.sourceTxHash || item.sourceTx!;
        const domain = getCctpDomain(item.fromChain);
        if (domain === undefined) continue;

        const irisBaseUrl = "https://iris-api.circle.com";

        try {
          const res = await fetch(`${irisBaseUrl}/v2/messages/${domain}?transactionHash=${sHash}`);
          if (res.ok) {
            const data = await res.json();
            const msg = data?.messages?.[0];
            const candidate = msg?.forwardTxHash || msg?.destinationMintTxHash;
            if (
              candidate &&
              typeof candidate === "string" &&
              candidate.startsWith("0x") &&
              candidate.toLowerCase() !== sHash.toLowerCase()
            ) {
              item.destTx = candidate;
              item.destinationTxHash = candidate;
              if (item.status !== "Completed") {
                item.status = "Completed";
              }
              transfersModified = true;
            }
          }
        } catch {
          // Transient Iris lookup failure; will retry on subsequent mount
        }
      }

      if (cacheModified) {
        try {
          localStorage.setItem("paygrix_tx_owner_cache", JSON.stringify(ownerCache));
        } catch {}
      }

      if (transfersModified) {
        try {
          localStorage.setItem("bridge_transfers", JSON.stringify(allTransfers));
        } catch {}
        const finalTransfers = allTransfers.filter((item) => {
          const initiator = getBridgeInitiator(item);
          if (initiator) return matchesCurrentWallet(initiator);
          if (item.sourceTx && ownerCache[item.sourceTx.toLowerCase()]) {
            return matchesCurrentWallet(ownerCache[item.sourceTx.toLowerCase()]);
          }
          return false;
        });
        if (isMounted) {
          setTransfers(finalTransfers);
        }
      }
    };

    resolveLegacyRecords();

    return () => {
      isMounted = false;
      if (typeof window !== "undefined") {
        window.removeEventListener("paygrix_bridge_history_updated", handleHistoryUpdate);
        window.removeEventListener("storage", handleStorage);
      }
    };
  }, [loadHistory, address]);

  return (
    <AppShell>
      <PageHeader
        eyebrow="Liquidity & Bridge"
        title="Liquidity Management"
        description="Bridge USDC and EURC seamlessly across supported Mainnet networks."
        action={isConnected && address ? (
          <Button type="button" variant="outline" size="sm" onClick={() => setIsHistoryOpen((open) => !open)} className="gap-2 border-white/10 bg-white/[0.03] text-slate-200 hover:bg-white/[0.08]">
            {isHistoryOpen ? <X className="h-4 w-4" /> : <History className="h-4 w-4" />}
            {isHistoryOpen ? "Close history" : "History"}
          </Button>
        ) : undefined}
      />

      {isHistoryOpen && isConnected && address && (
        <div className="mb-6">
          <TransferHistory transfers={transfers} isConnected={true} />
        </div>
      )}

      <div className="space-y-4">
        <div className="w-full max-w-[500px] mx-auto">
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#060f24]/80 border border-white/10">
            {(["USDC", "EURC"] as const).map((assetKey) => {
              const assetCfg = BRIDGE_ASSETS[assetKey];
              const isActive = selectedAsset === assetKey;
              return (
                <button
                  key={assetKey}
                  type="button"
                  onClick={() => setSelectedAsset(assetKey)}
                  aria-pressed={isActive}
                  className={cn(
                    "flex items-center justify-center gap-2 rounded-lg py-2 px-3 text-xs font-bold transition-all cursor-pointer",
                    isActive
                      ? assetKey === "EURC"
                        ? "bg-purple-600/25 border border-purple-400/40 text-white shadow-sm"
                        : "bg-indigo-600/25 border border-indigo-400/40 text-white shadow-sm"
                      : "text-slate-400 hover:text-white border border-transparent"
                  )}
                >
                  <Image
                    src={assetCfg.icon}
                    alt={assetCfg.symbol}
                    width={16}
                    height={16}
                    className="h-4 w-4 object-contain"
                  />
                  <span>{assetCfg.symbol}</span>
                  <span className="text-[10px] font-mono text-slate-400">
                    {assetKey === "USDC" ? "CCTP V2" : "CCTPx"}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {selectedAsset === "EURC" ? <EurcBridgeForm /> : <MainnetBridgeForm />}
      </div>

    </AppShell>
  );
}
