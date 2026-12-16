"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useAccount, useSwitchChain } from "wagmi";
import { isAddress, zeroAddress } from "viem";
import { ensureWalletNetwork, isUserRejectionError, parseChainId } from "@/lib/network-switch";
import {
  EURC_MAINNET_CHAINS,
  EurcBridgeError,
  EurcBridgeEstimate,
  EurcBridgeExecutionResult,
  EurcBridgeProgressEvent,
  EurcBridgeStage,
  EurcBridgeTransferRecord,
  EurcChainKey,
  EurcRouteResolution,
  MinimalWalletProvider,
  estimateEurcBridge,
  executeEurcBridge,
  fetchEurcAndNativeBalances,
  loadEurcTransfersForWallet,
  parseEurcAmountStrict,
  reconcileEurcTransferStatus,
  resolveBridgeTransferAsset,
  resolveEurcRouteFromRegistry,
  retryEurcBridge,
  saveEurcTransfersForWallet,
  syncEurcTransferToUniversalHistory,
  validateQuoteEnvelopeForExecution,
  type EurcReconciliationResult,
} from "@/lib/eurc-cctpx";

export {
  loadEurcTransfersForWallet,
  resolveBridgeTransferAsset,
  syncEurcTransferToUniversalHistory,
};
export type { EurcBridgeTransferRecord };

export function useEurcBridge() {
  const { address, isConnected, connector } = useAccount();
  const { switchChainAsync } = useSwitchChain();

  const [stage, setStage] = useState<EurcBridgeStage>("idle");
  const [routeResolution, setRouteResolution] = useState<EurcRouteResolution | null>(null);
  const [isCheckingRoute, setIsCheckingRoute] = useState<boolean>(false);

  const [sourceBalance, setSourceBalance] = useState<string>("0.00");
  const [destBalance, setDestBalance] = useState<string>("0.00");
  const [sourceNativeBalance, setSourceNativeBalance] = useState<string>("0");
  const [sourceNativeSymbol, setSourceNativeSymbol] = useState<"USDC" | "ETH">("USDC");
  const [isLoadingBalance, setIsLoadingBalance] = useState<boolean>(false);

  const [estimate, setEstimate] = useState<EurcBridgeEstimate | null>(null);
  const [isEstimating, setIsEstimating] = useState<boolean>(false);
  const [quoteSecondsRemaining, setQuoteSecondsRemaining] = useState<number | null>(null);
  const [isQuoteExpired, setIsQuoteExpired] = useState<boolean>(false);

  const [approveTxHash, setApproveTxHash] = useState<string | null>(null);
  const [sourceTxHash, setSourceTxHash] = useState<string | null>(null);
  const [destinationTxHash, setDestinationTxHash] = useState<string | null>(null);
  const [forwardState, setForwardState] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [pendingTransfers, setPendingTransfers] = useState<EurcBridgeTransferRecord[]>([]);
  const [checkingTransferIds, setCheckingTransferIds] = useState<Record<string, boolean>>({});

  const isSubmittingRef = useRef<boolean>(false);
  const inFlightReconcileIdsRef = useRef<Set<string>>(new Set());
  const balanceReqIdRef = useRef<number>(0);
  const routeReqIdRef = useRef<number>(0);
  const estimateReqIdRef = useRef<number>(0);
  const isMountedRef = useRef<boolean>(true);
  const walletSessionIdRef = useRef<number>(0);
  const sourceTxHashRef = useRef<string | null>(sourceTxHash);
  const activeWalletRef = useRef<string | undefined>(
    isConnected && address ? address.toLowerCase() : undefined
  );

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  sourceTxHashRef.current = sourceTxHash;
  activeWalletRef.current = isConnected && address ? address.toLowerCase() : undefined;

  const getWalletProvider = useCallback(async (): Promise<MinimalWalletProvider> => {
    const connProvider = (await connector?.getProvider?.()) as MinimalWalletProvider | undefined;
    if (connProvider && typeof connProvider.request === "function") {
      return connProvider;
    }
    if (typeof window !== "undefined") {
      const winEth = (window as unknown as { ethereum?: MinimalWalletProvider }).ethereum;
      if (winEth && typeof winEth.request === "function") {
        return winEth;
      }
    }
    throw new EurcBridgeError("No EIP-1193 wallet provider detected.", {
      code: "NO_PROVIDER",
    });
  }, [connector]);

  const upsertWalletRecord = useCallback(
    (wallet: string, record: EurcBridgeTransferRecord) => {
      const existing = loadEurcTransfersForWallet(wallet);
      const idx = existing.findIndex((r) => r.id === record.id);
      const next =
        idx !== -1
          ? existing.map((r, i) => (i === idx ? record : r))
          : [record, ...existing];
      saveEurcTransfersForWallet(wallet, next);
      syncEurcTransferToUniversalHistory(record, wallet);
      if (isMountedRef.current && activeWalletRef.current === wallet.toLowerCase()) {
        setPendingTransfers(next.filter((r) => r.status !== "Completed"));
      }
    },
    []
  );

  const applyReconcileOutcomeToRecord = useCallback(
    (
      wallet: string,
      record: EurcBridgeTransferRecord,
      res: EurcReconciliationResult
    ): EurcBridgeTransferRecord => {
      const isCurrentActiveWallet =
        isMountedRef.current && activeWalletRef.current === wallet.toLowerCase();
      const activeSourceTxHash = sourceTxHashRef.current;
      const matchesCurrentSourceTx =
        Boolean(activeSourceTxHash) &&
        activeSourceTxHash!.toLowerCase() === record.sourceTxHash.toLowerCase();

      if (res.outcome === "completed") {
        const updated: EurcBridgeTransferRecord = {
          ...record,
          status: "Completed",
          hasOutstandingTransfer: false,
          supportsRetry: false,
          destinationTxHash: res.destinationTxHash ?? record.destinationTxHash,
          forwardState: res.forwardState ?? record.forwardState,
          error: undefined,
        };
        upsertWalletRecord(wallet, updated);
        if (isCurrentActiveWallet && matchesCurrentSourceTx) {
          setDestinationTxHash(updated.destinationTxHash ?? null);
          setForwardState(updated.forwardState ?? null);
          setStage("complete");
        }
        return updated;
      }

      if (res.outcome === "failed" || res.outcome === "reverted") {
        const updated: EurcBridgeTransferRecord = {
          ...record,
          status: "Failed",
          hasOutstandingTransfer: false,
          supportsRetry: false,
          forwardState: res.forwardState ?? record.forwardState,
          error: res.errorMessage ?? record.error,
        };
        upsertWalletRecord(wallet, updated);
        if (isCurrentActiveWallet && matchesCurrentSourceTx) {
          setError(updated.error || "EURC transfer failed.");
          setStage("failed");
        }
        return updated;
      }

      // Uncertain / in-flight: preserve Pending & hasOutstandingTransfer=true
      const updated: EurcBridgeTransferRecord = {
        ...record,
        status: "Pending",
        hasOutstandingTransfer: true,
        forwardState: res.forwardState ?? record.forwardState,
      };
      upsertWalletRecord(wallet, updated);
      return updated;
    },
    [upsertWalletRecord]
  );

  // Reset operation state cleanly whenever wallet connects/disconnects/changes
  useEffect(() => {
    const sessionAtStart = ++walletSessionIdRef.current;
    let cancelled = false;

    setEstimate(null);
    setQuoteSecondsRemaining(null);
    setIsQuoteExpired(false);
    setError(null);
    setApproveTxHash(null);
    setSourceTxHash(null);
    setDestinationTxHash(null);
    setForwardState(null);
    setWarnings([]);
    setStatusNotice(null);
    setStage("idle");
    isSubmittingRef.current = false;
    inFlightReconcileIdsRef.current.clear();
    setCheckingTransferIds({});

    if (isConnected && address) {
      const initiator = address;
      const initiatorLower = address.toLowerCase();
      const records = loadEurcTransfersForWallet(initiator);
      setPendingTransfers(records.filter((r) => r.status !== "Completed"));
      records.forEach((rec) => syncEurcTransferToUniversalHistory(rec, initiator));

      const pendingToCheck = records.filter((r) => r.status === "Pending" && Boolean(r.sourceTxHash));
      if (pendingToCheck.length > 0) {
        void (async () => {
          for (const rec of pendingToCheck) {
            if (
              cancelled ||
              !isMountedRef.current ||
              walletSessionIdRef.current !== sessionAtStart ||
              activeWalletRef.current !== initiatorLower
            ) {
              return;
            }
            if (inFlightReconcileIdsRef.current.has(rec.id)) continue;
            inFlightReconcileIdsRef.current.add(rec.id);
            try {
              const outcome = await reconcileEurcTransferStatus({
                sourceChain: rec.sourceChain,
                sourceTxHash: rec.sourceTxHash,
              });
              if (
                cancelled ||
                !isMountedRef.current ||
                walletSessionIdRef.current !== sessionAtStart ||
                activeWalletRef.current !== initiatorLower
              ) {
                return;
              }
              applyReconcileOutcomeToRecord(initiator, rec, outcome);
            } finally {
              if (walletSessionIdRef.current === sessionAtStart) {
                inFlightReconcileIdsRef.current.delete(rec.id);
              }
            }
          }
        })();
      }
    } else {
      setPendingTransfers([]);
      setSourceBalance("0.00");
      setDestBalance("0.00");
      setSourceNativeBalance("0");
    }

    return () => {
      cancelled = true;
      walletSessionIdRef.current += 1;
    };
  }, [isConnected, address, applyReconcileOutcomeToRecord]);

  // Quote expiry countdown timer
  useEffect(() => {
    if (!estimate) {
      setQuoteSecondsRemaining(null);
      setIsQuoteExpired(false);
      return;
    }

    const updateCountdown = () => {
      const nowSec = Math.floor(Date.now() / 1000);
      const remaining = estimate.expiresAt - nowSec;
      if (remaining <= 0) {
        setQuoteSecondsRemaining(0);
        setIsQuoteExpired(true);
      } else {
        setQuoteSecondsRemaining(remaining);
        setIsQuoteExpired(false);
      }
    };

    updateCountdown();
    const interval = setInterval(updateCountdown, 1000);
    return () => clearInterval(interval);
  }, [estimate]);

  const checkRouteAvailability = useCallback(
    async (sourceChain: string, destinationChain: string, forceRefresh = false) => {
      const reqId = ++routeReqIdRef.current;
      setIsCheckingRoute(true);
      try {
        const res = await resolveEurcRouteFromRegistry({
          sourceChain,
          destinationChain,
          forceRefresh,
        });
        if (reqId === routeReqIdRef.current) {
          setRouteResolution(res);
        }
        return res;
      } finally {
        if (reqId === routeReqIdRef.current) {
          setIsCheckingRoute(false);
        }
      }
    },
    []
  );

  const refreshBalances = useCallback(
    async (sourceChain: EurcChainKey, destinationChain: EurcChainKey) => {
      const reqId = ++balanceReqIdRef.current;
      if (!isConnected || !address) {
        setSourceBalance("0.00");
        setDestBalance("0.00");
        setSourceNativeBalance("0");
        return;
      }

      setIsLoadingBalance(true);
      try {
        const [srcSnap, dstSnap] = await Promise.all([
          fetchEurcAndNativeBalances(sourceChain, address),
          sourceChain === destinationChain
            ? fetchEurcAndNativeBalances(sourceChain, address)
            : fetchEurcAndNativeBalances(destinationChain, address),
        ]);

        if (reqId !== balanceReqIdRef.current) return;
        setSourceBalance(srcSnap.eurcBalance);
        setSourceNativeBalance(srcSnap.nativeBalance);
        setSourceNativeSymbol(srcSnap.nativeSymbol);
        setDestBalance(dstSnap.eurcBalance);
      } catch (err) {
        if (reqId !== balanceReqIdRef.current) return;
        console.error("Failed to fetch EURC balances:", err);
      } finally {
        if (reqId === balanceReqIdRef.current) {
          setIsLoadingBalance(false);
        }
      }
    },
    [isConnected, address]
  );

  const clearQuote = useCallback(() => {
    estimateReqIdRef.current += 1;
    setEstimate(null);
    setQuoteSecondsRemaining(null);
    setIsQuoteExpired(false);
  }, []);

  const fetchQuote = useCallback(
    async (params: {
      sourceChain: EurcChainKey;
      destinationChain: EurcChainKey;
      amount: string;
      recipientAddress: string;
    }): Promise<EurcBridgeEstimate | null> => {
      const reqId = ++estimateReqIdRef.current;
      setError(null);

      if (!isConnected || !address) {
        setError("Connect your wallet to fetch a live Circle CCTPx quote.");
        return null;
      }

      try {
        parseEurcAmountStrict(params.amount);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Invalid EURC amount.");
        return null;
      }

      if (!isAddress(params.recipientAddress) || params.recipientAddress.toLowerCase() === zeroAddress) {
        setError("Enter a valid destination recipient address.");
        return null;
      }

      setIsEstimating(true);
      setStage((prev) => (prev === "idle" || prev === "ready" || prev === "failed" ? "estimating" : prev));

      try {
        const provider = await getWalletProvider();
        const quoteEstimate = await estimateEurcBridge({
          sourceChain: params.sourceChain,
          destinationChain: params.destinationChain,
          amount: params.amount,
          recipientAddress: params.recipientAddress,
          walletProvider: provider,
        });

        if (reqId !== estimateReqIdRef.current) return null;
        if (activeWalletRef.current !== address.toLowerCase()) return null;

        setEstimate(quoteEstimate);
        setIsQuoteExpired(false);
        setStage("ready");
        return quoteEstimate;
      } catch (err: unknown) {
        if (reqId !== estimateReqIdRef.current) return null;
        const msg = err instanceof Error ? err.message : "Failed to fetch Circle CCTPx quote.";
        setEstimate(null);
        setError(msg);
        setStage("idle");
        return null;
      } finally {
        if (reqId === estimateReqIdRef.current) {
          setIsEstimating(false);
        }
      }
    },
    [isConnected, address, getWalletProvider]
  );

  const checkPendingEurcTransferStatus = useCallback(
    async (recordId: string): Promise<EurcReconciliationResult | null> => {
      if (!isConnected || !address) {
        setError("Connect your wallet to check EURC transfer status.");
        return null;
      }
      if (inFlightReconcileIdsRef.current.has(recordId)) {
        return null;
      }

      const sessionAtStart = walletSessionIdRef.current;
      const initiator = address;
      const initiatorLower = address.toLowerCase();
      const record = loadEurcTransfersForWallet(initiator).find((r) => r.id === recordId);
      if (!record || !record.sourceTxHash) {
        setError("Transfer source transaction hash was not found.");
        return null;
      }

      inFlightReconcileIdsRef.current.add(recordId);
      setCheckingTransferIds((prev) => ({ ...prev, [recordId]: true }));
      setStatusNotice(null);

      try {
        const res = await reconcileEurcTransferStatus({
          sourceChain: record.sourceChain,
          sourceTxHash: record.sourceTxHash,
        });

        if (
          !isMountedRef.current ||
          walletSessionIdRef.current !== sessionAtStart ||
          activeWalletRef.current !== initiatorLower
        ) {
          return null;
        }

        applyReconcileOutcomeToRecord(initiator, record, res);

        if (res.outcome === "completed") {
          setStatusNotice(
            `EURC transfer confirmed on ${record.destinationChain}. Route lock cleared.`
          );
          await refreshBalances(record.sourceChain, record.destinationChain);
        } else if (res.outcome === "failed" || res.outcome === "reverted") {
          setStatusNotice(
            res.errorMessage || "EURC transfer reached terminal failure state. Route unlocked."
          );
        } else {
          setStatusNotice(
            res.reason ||
              "EURC transfer is still settling on Circle IRIS. Route remains protected."
          );
        }

        return res;
      } finally {
        if (walletSessionIdRef.current === sessionAtStart) {
          inFlightReconcileIdsRef.current.delete(recordId);
        }
        if (isMountedRef.current && walletSessionIdRef.current === sessionAtStart) {
          setCheckingTransferIds((prev) => {
            const next = { ...prev };
            delete next[recordId];
            return next;
          });
        }
      }
    },
    [isConnected, address, applyReconcileOutcomeToRecord, refreshBalances]
  );

  const startEurcBridge = useCallback(
    async (params: {
      sourceChain: EurcChainKey;
      destinationChain: EurcChainKey;
      amount: string;
      recipientAddress: string;
    }) => {
      if (!isConnected || !address) {
        setError("Connect your wallet to bridge EURC.");
        return;
      }

      if (isSubmittingRef.current) {
        setError("A EURC bridge transaction is already in progress.");
        return;
      }

      const activeRouteInFlight = pendingTransfers.some(
        (t) =>
          t.sourceChain === params.sourceChain &&
          t.destinationChain === params.destinationChain &&
          t.status === "Pending" &&
          t.hasOutstandingTransfer
      );
      if (activeRouteInFlight) {
        setError(
          `An active EURC transfer on ${params.sourceChain} → ${params.destinationChain} is still settling. Complete or check it below before starting another.`
        );
        return;
      }

      if (!estimate) {
        setError("Fetch a fresh Circle CCTPx quote before bridging EURC.");
        return;
      }

      const quoteCheck = validateQuoteEnvelopeForExecution(estimate.quote);
      if (!quoteCheck.valid) {
        setIsQuoteExpired(quoteCheck.expired);
        setError(quoteCheck.reason || "CCTPx quote has expired. Please refresh quote.");
        return;
      }

      isSubmittingRef.current = true;
      setError(null);
      setWarnings([]);
      setApproveTxHash(null);
      setSourceTxHash(null);
      setDestinationTxHash(null);
      setForwardState(null);

      const initiatorWallet = address;
      const sourceCfg = EURC_MAINNET_CHAINS[params.sourceChain];
      const timestamp = new Date().toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
      const transferId = `eurc-cctpx-${Date.now()}`;

      try {
        const provider = await getWalletProvider();

        // Ensure wallet is on the source network via safe switch flow
        const currentHex = await provider.request({ method: "eth_chainId" });
        const currentChain = parseChainId(currentHex);
        if (currentChain !== sourceCfg.chainId) {
          const switchRes = await ensureWalletNetwork({
            provider,
            targetChainId: sourceCfg.chainId,
            switchChainAsync: switchChainAsync
              ? ({ chainId }: { chainId: number }) => switchChainAsync({ chainId })
              : undefined,
          });
          if (!switchRes.success) {
            if (switchRes.rejected) {
              setStage("ready");
              setError("Network switch cancelled by user.");
              return;
            }
            throw new EurcBridgeError(
              switchRes.error || `Please switch your wallet to ${params.sourceChain}.`,
              { code: "WRONG_NETWORK" }
            );
          }
        }

        // Re-check active account after any wallet modal prompt
        if (activeWalletRef.current !== initiatorWallet.toLowerCase()) {
          throw new EurcBridgeError(
            "Wallet account changed before signing. Please try again.",
            { code: "ACCOUNT_CHANGED" }
          );
        }

        setStage("approving");

        const result: EurcBridgeExecutionResult = await executeEurcBridge({
          sourceChain: params.sourceChain,
          destinationChain: params.destinationChain,
          amount: params.amount,
          recipientAddress: params.recipientAddress,
          walletAddress: initiatorWallet,
          walletProvider: provider,
          estimate,
          onProgress: (ev: EurcBridgeProgressEvent) => {
            if (activeWalletRef.current !== initiatorWallet.toLowerCase()) return;
            setStage(ev.stage);
            if (ev.approveTxHash) setApproveTxHash(ev.approveTxHash);
            if (ev.sourceTxHash) {
              setSourceTxHash(ev.sourceTxHash);
              upsertWalletRecord(initiatorWallet, {
                id: transferId,
                asset: "EURC",
                protocol: "CCTPX",
                sourceChain: params.sourceChain,
                destinationChain: params.destinationChain,
                amount: estimate.amount,
                senderAddress: initiatorWallet,
                recipientAddress: estimate.recipientAddress,
                tokenId: estimate.tokenId,
                approveTxHash: ev.approveTxHash,
                sourceTxHash: ev.sourceTxHash,
                feeAmount: estimate.feeAmountFormatted,
                feeToken: estimate.feeTokenSymbol,
                status: "Pending",
                supportsRetry: true,
                hasOutstandingTransfer: true,
                timestamp,
              });
            }
            if (ev.destinationTxHash) setDestinationTxHash(ev.destinationTxHash);
            if (ev.forwardState) setForwardState(ev.forwardState);
          },
        });

        if (activeWalletRef.current !== initiatorWallet.toLowerCase()) return;

        setWarnings(result.warnings);
        if (result.approveTxHash) setApproveTxHash(result.approveTxHash);
        if (result.sourceTxHash) setSourceTxHash(result.sourceTxHash);
        if (result.destinationTxHash) setDestinationTxHash(result.destinationTxHash);
        if (result.forwardState) setForwardState(result.forwardState);

        if (result.state === "success") {
          setStage("complete");
          if (result.sourceTxHash) {
            upsertWalletRecord(initiatorWallet, {
              id: transferId,
              asset: "EURC",
              protocol: "CCTPX",
              sourceChain: params.sourceChain,
              destinationChain: params.destinationChain,
              amount: result.amount,
              senderAddress: initiatorWallet,
              recipientAddress: result.recipientAddress,
              tokenId: result.tokenId,
              approveTxHash: result.approveTxHash,
              sourceTxHash: result.sourceTxHash,
              destinationTxHash: result.destinationTxHash,
              forwardState: result.forwardState,
              feeAmount: result.feeAmountFormatted,
              feeToken: result.feeTokenSymbol,
              status: "Completed",
              supportsRetry: false,
              hasOutstandingTransfer: false,
              timestamp,
              rawResult: result.rawResult,
            });
          }
          setEstimate(null);
          await refreshBalances(params.sourceChain, params.destinationChain);
        } else if (result.userRejected && !result.hasOutstandingTransfer) {
          setStage("ready");
          setError("Transaction cancelled in wallet.");
        } else {
          setStage(result.supportsRetry ? "recoverable" : "failed");
          setError(result.errorMessage || "EURC transfer did not complete.");
          if (result.sourceTxHash) {
            upsertWalletRecord(initiatorWallet, {
              id: transferId,
              asset: "EURC",
              protocol: "CCTPX",
              sourceChain: params.sourceChain,
              destinationChain: params.destinationChain,
              amount: result.amount,
              senderAddress: initiatorWallet,
              recipientAddress: result.recipientAddress,
              tokenId: result.tokenId,
              approveTxHash: result.approveTxHash,
              sourceTxHash: result.sourceTxHash,
              destinationTxHash: result.destinationTxHash,
              forwardState: result.forwardState,
              feeAmount: result.feeAmountFormatted,
              feeToken: result.feeTokenSymbol,
              status: result.hasOutstandingTransfer ? "Pending" : "Failed",
              supportsRetry: result.supportsRetry,
              hasOutstandingTransfer: result.hasOutstandingTransfer,
              error: result.errorMessage,
              timestamp,
              rawResult: result.rawResult,
            });
          }
        }
      } catch (err: unknown) {
        if (isUserRejectionError(err) || (err instanceof EurcBridgeError && err.userRejected)) {
          setStage(estimate ? "ready" : "idle");
          setError("Transaction cancelled in wallet.");
        } else {
          const msg = err instanceof Error ? err.message : "EURC bridge execution failed.";
          setStage("failed");
          setError(msg);
          if (err instanceof EurcBridgeError && err.code === "QUOTE_EXPIRED") {
            setIsQuoteExpired(true);
          }
        }
      } finally {
        isSubmittingRef.current = false;
      }
    },
    [
      isConnected,
      address,
      pendingTransfers,
      estimate,
      getWalletProvider,
      switchChainAsync,
      upsertWalletRecord,
      refreshBalances,
    ]
  );

  const retryFailedEurcBridge = useCallback(
    async (recordId: string) => {
      if (!isConnected || !address) {
        setError("Connect your wallet to retry this transfer.");
        return;
      }
      if (isSubmittingRef.current || inFlightReconcileIdsRef.current.has(recordId)) {
        setError("A EURC bridge operation is already in progress.");
        return;
      }

      const sessionAtStart = walletSessionIdRef.current;
      const initiator = address;
      const initiatorLower = address.toLowerCase();
      const record = loadEurcTransfersForWallet(initiator).find((r) => r.id === recordId);
      if (!record) {
        setError("Transfer record was not found.");
        return;
      }

      // First reconcile authoritatively via source receipt & IRIS before resuming kit.retry
      isSubmittingRef.current = true;
      inFlightReconcileIdsRef.current.add(recordId);
      setError(null);
      setStatusNotice(null);

      try {
        const preCheck = await reconcileEurcTransferStatus({
          sourceChain: record.sourceChain,
          sourceTxHash: record.sourceTxHash,
        });
        if (
          !isMountedRef.current ||
          walletSessionIdRef.current !== sessionAtStart ||
          activeWalletRef.current !== initiatorLower
        ) {
          return;
        }

        if (preCheck.outcome !== "uncertain") {
          applyReconcileOutcomeToRecord(initiator, record, preCheck);
          if (preCheck.outcome === "completed") {
            setStatusNotice(`EURC transfer already settled on ${record.destinationChain}.`);
            await refreshBalances(record.sourceChain, record.destinationChain);
          } else {
            setError(preCheck.errorMessage || "EURC transfer failed on-chain or in relayer.");
          }
          return;
        }

        if (!record.rawResult) {
          setStatusNotice(
            preCheck.reason ||
              "Transfer is still in progress on Circle IRIS. Check Status again shortly."
          );
          return;
        }

        setStage("attesting");
        setSourceTxHash(record.sourceTxHash);

        const provider = await getWalletProvider();
        if (
          !isMountedRef.current ||
          walletSessionIdRef.current !== sessionAtStart ||
          activeWalletRef.current !== initiatorLower
        ) {
          return;
        }
        const result = await retryEurcBridge({
          previousResult: record.rawResult,
          sourceChain: record.sourceChain,
          destinationChain: record.destinationChain,
          feeAmountFormatted: record.feeAmount,
          feeTokenSymbol: record.feeToken,
          walletProvider: provider,
          onProgress: (ev) => {
            if (
              !isMountedRef.current ||
              walletSessionIdRef.current !== sessionAtStart ||
              activeWalletRef.current !== initiatorLower
            ) {
              return;
            }
            setStage(ev.stage);
            if (ev.destinationTxHash) setDestinationTxHash(ev.destinationTxHash);
            if (ev.forwardState) setForwardState(ev.forwardState);
          },
        });

        if (
          !isMountedRef.current ||
          walletSessionIdRef.current !== sessionAtStart ||
          activeWalletRef.current !== initiatorLower
        ) {
          return;
        }

        setWarnings(result.warnings);
        if (result.destinationTxHash) setDestinationTxHash(result.destinationTxHash);
        if (result.forwardState) setForwardState(result.forwardState);

        if (result.state === "success") {
          setStage("complete");
          upsertWalletRecord(initiator, {
            ...record,
            destinationTxHash: result.destinationTxHash ?? record.destinationTxHash,
            forwardState: result.forwardState ?? record.forwardState,
            status: "Completed",
            supportsRetry: false,
            hasOutstandingTransfer: false,
            error: undefined,
            rawResult: result.rawResult,
          });
          await refreshBalances(record.sourceChain, record.destinationChain);
        } else {
          setStage(result.supportsRetry ? "recoverable" : "failed");
          setError(result.errorMessage || "Retry did not reach destination completion.");
          upsertWalletRecord(initiator, {
            ...record,
            status: result.hasOutstandingTransfer ? "Pending" : "Failed",
            supportsRetry: result.supportsRetry,
            hasOutstandingTransfer: result.hasOutstandingTransfer,
            error: result.errorMessage,
            rawResult: result.rawResult,
          });
        }
      } catch (err: unknown) {
        if (
          isMountedRef.current &&
          walletSessionIdRef.current === sessionAtStart &&
          activeWalletRef.current === initiatorLower
        ) {
          const msg = err instanceof Error ? err.message : "Failed to resume EURC transfer.";
          setStage("recoverable");
          setError(msg);
        }
      } finally {
        if (walletSessionIdRef.current === sessionAtStart) {
          inFlightReconcileIdsRef.current.delete(recordId);
          isSubmittingRef.current = false;
        }
      }
    },
    [
      isConnected,
      address,
      getWalletProvider,
      upsertWalletRecord,
      applyReconcileOutcomeToRecord,
      refreshBalances,
    ]
  );

  const resetState = useCallback(() => {
    estimateReqIdRef.current += 1;
    setStage("idle");
    setEstimate(null);
    setQuoteSecondsRemaining(null);
    setIsQuoteExpired(false);
    setApproveTxHash(null);
    setSourceTxHash(null);
    setDestinationTxHash(null);
    setForwardState(null);
    setWarnings([]);
    setStatusNotice(null);
    setError(null);
  }, []);

  return {
    stage,
    routeResolution,
    isCheckingRoute,
    sourceBalance,
    destBalance,
    sourceNativeBalance,
    sourceNativeSymbol,
    isLoadingBalance,
    estimate,
    isEstimating,
    quoteSecondsRemaining,
    isQuoteExpired,
    approveTxHash,
    sourceTxHash,
    destinationTxHash,
    forwardState,
    warnings,
    statusNotice,
    error,
    pendingTransfers,
    checkingTransferIds,
    checkRouteAvailability,
    refreshBalances,
    fetchQuote,
    clearQuote,
    startEurcBridge,
    checkPendingEurcTransferStatus,
    retryFailedEurcBridge,
    resetState,
  };
}
