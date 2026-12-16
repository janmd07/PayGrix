"use client";

import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  Clock,
  Coins,
  ExternalLink,
  Globe,
  Loader2,
  Lock,
  RefreshCw,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import { useAccount, useConnect } from "wagmi";
import { isAddress, parseUnits, zeroAddress } from "viem";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { getBridgeExplorerTxUrl, type BridgeAsset } from "@/config/bridge-assets";
import { BridgeTokenSelector } from "@/components/bridge/bridge-token-selector";
import {
  EURC_ASSET_DECIMALS,
  EURC_MAINNET_CHAINS,
  EURC_MIN_AMOUNT_ATOMIC,
  type EurcChainKey,
} from "@/lib/eurc-cctpx";
import { useEurcBridge } from "@/hooks/use-eurc-bridge";

const SELECTABLE_EURC_CHAINS: Array<{
  name: EurcChainKey;
  logo: string;
  dotColor: string;
}> = [
  {
    name: "Arc Mainnet",
    logo: "/chains/arc.png",
    dotColor: "bg-blue-400",
  },
  {
    name: "Base Mainnet",
    logo: "/chains/base.png",
    dotColor: "bg-emerald-400",
  },
];

function safeParseUnits(val: string, decimals: number): bigint | null {
  const trimmed = val.trim();
  if (!trimmed || !/^\d+(\.\d+)?$/.test(trimmed)) return null;
  const parts = trimmed.split(".");
  if (parts[1] && parts[1].length > decimals) return null;
  try {
    return parseUnits(trimmed, decimals);
  } catch {
    return null;
  }
}

interface EurcBridgeFormProps {
  selectedAsset?: BridgeAsset;
  onAssetChange?: (asset: BridgeAsset) => void;
}

export function EurcBridgeForm({
  selectedAsset = "EURC",
  onAssetChange,
}: EurcBridgeFormProps = {}) {
  const { address, isConnected } = useAccount();
  const { connectors, connect } = useConnect();
  const availableConnector = connectors[0];

  const [sourceChain, setSourceChain] = useState<EurcChainKey>("Arc Mainnet");
  const [destinationChain, setDestinationChain] = useState<EurcChainKey>("Base Mainnet");
  const [amount, setAmount] = useState<string>("");
  const [recipientAddress, setRecipientAddress] = useState<string>("");
  const [isCustomRecipientOpen, setIsCustomRecipientOpen] = useState<boolean>(false);
  const [activeDropdown, setActiveDropdown] = useState<"source" | "destination" | null>(null);
  const [failedLogos, setFailedLogos] = useState<Record<string, boolean>>({});

  const {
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
  } = useEurcBridge();

  useEffect(() => {
    setRecipientAddress(address || "");
    setIsCustomRecipientOpen(false);
  }, [address]);

  useEffect(() => {
    checkRouteAvailability(sourceChain, destinationChain);
    refreshBalances(sourceChain, destinationChain);
  }, [sourceChain, destinationChain, checkRouteAvailability, refreshBalances]);

  // Clear stale quotes immediately when parameters change
  useEffect(() => {
    clearQuote();
  }, [sourceChain, destinationChain, amount, recipientAddress, isCustomRecipientOpen, clearQuote]);

  useEffect(() => {
    if (!activeDropdown) return;
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as HTMLElement;
      if (!target.closest(".eurc-chain-selector")) {
        setActiveDropdown(null);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [activeDropdown]);

  const isSameChain = sourceChain === destinationChain;
  const amountAtomic = useMemo(() => safeParseUnits(amount, EURC_ASSET_DECIMALS), [amount]);
  const sourceBalanceAtomic = useMemo(
    () => safeParseUnits(sourceBalance || "0", EURC_ASSET_DECIMALS) ?? BigInt(0),
    [sourceBalance]
  );
  const sourceNativeAtomic = useMemo(
    () => safeParseUnits(sourceNativeBalance || "0", 18) ?? BigInt(0),
    [sourceNativeBalance]
  );

  const isAmountPrecisionValid = amount.trim() === "" || amountAtomic !== null;
  const isValidAmount = amountAtomic !== null && amountAtomic >= EURC_MIN_AMOUNT_ATOMIC;
  const isOverBalance = isValidAmount && amountAtomic > sourceBalanceAtomic;

  const isInsufficientNativeFee = Boolean(
    isConnected &&
      estimate &&
      estimate.isNativeFee &&
      sourceNativeAtomic < estimate.feeTotalAtomic
  );

  const effectiveRecipient = (
    isCustomRecipientOpen ? recipientAddress : address || recipientAddress || ""
  ).trim();
  const isRecipientValid =
    effectiveRecipient !== "" &&
    isAddress(effectiveRecipient) &&
    effectiveRecipient.toLowerCase() !== zeroAddress;

  const isRouteSupported = routeResolution?.status === "supported";
  const isRouteUnavailable = routeResolution?.status === "unavailable";
  const isRouteUnsupported = routeResolution?.status === "unsupported";

  const activeRouteTransfers = pendingTransfers.filter(
    (t) =>
      t.sourceChain === sourceChain &&
      t.destinationChain === destinationChain &&
      t.status === "Pending" &&
      t.hasOutstandingTransfer
  );
  const hasActiveRouteTransfer = activeRouteTransfers.length > 0;

  const isExecutingStage =
    stage === "approving" ||
    stage === "approvingFee" ||
    stage === "transferring" ||
    stage === "attesting" ||
    stage === "forwarding";
  const isSelectDisabled = isExecutingStage;

  // Automatically fetch a fresh CCTPx quote after valid input settles
  useEffect(() => {
    if (
      !isConnected ||
      !isValidAmount ||
      isOverBalance ||
      !isRecipientValid ||
      isSameChain ||
      !isRouteSupported ||
      isExecutingStage ||
      hasActiveRouteTransfer
    ) {
      return;
    }

    const timer = setTimeout(() => {
      fetchQuote({
        sourceChain,
        destinationChain,
        amount: amount.trim(),
        recipientAddress: effectiveRecipient,
      });
    }, 550);

    return () => clearTimeout(timer);
  }, [
    isConnected,
    isValidAmount,
    isOverBalance,
    isRecipientValid,
    isSameChain,
    isRouteSupported,
    isExecutingStage,
    hasActiveRouteTransfer,
    sourceChain,
    destinationChain,
    amount,
    effectiveRecipient,
    fetchQuote,
  ]);

  const handleSelectSource = (next: EurcChainKey) => {
    setSourceChain(next);
    if (next === destinationChain) {
      setDestinationChain(next === "Arc Mainnet" ? "Base Mainnet" : "Arc Mainnet");
    }
    setActiveDropdown(null);
  };

  const handleSelectDestination = (next: EurcChainKey) => {
    setDestinationChain(next);
    if (next === sourceChain) {
      setSourceChain(next === "Arc Mainnet" ? "Base Mainnet" : "Arc Mainnet");
    }
    setActiveDropdown(null);
  };

  const handleSwapChains = () => {
    if (isSelectDisabled) return;
    setSourceChain(destinationChain);
    setDestinationChain(sourceChain);
  };

  const handleMaxClick = () => {
    if (sourceBalanceAtomic > BigInt(0)) {
      setAmount(sourceBalance);
    }
  };

  const isFormInvalid =
    !isValidAmount ||
    isOverBalance ||
    !isRecipientValid ||
    !isRouteSupported ||
    isSameChain ||
    isInsufficientNativeFee;

  const currentSourceCfg = EURC_MAINNET_CHAINS[sourceChain];
  const currentDestCfg = EURC_MAINNET_CHAINS[destinationChain];

  const renderChainSelector = (
    value: EurcChainKey,
    onChangeHandler: (val: EurcChainKey) => void,
    type: "source" | "destination"
  ) => {
    const isOpen = activeDropdown === type;
    const item = SELECTABLE_EURC_CHAINS.find((c) => c.name === value);
    const hasFailed = failedLogos[value];

    return (
      <div className="relative shrink-0 eurc-chain-selector">
        <button
          type="button"
          disabled={isSelectDisabled}
          aria-haspopup="listbox"
          aria-expanded={isOpen}
          onClick={() => {
            if (isSelectDisabled) return;
            setActiveDropdown(isOpen ? null : type);
          }}
          className={cn(
            "flex items-center bg-[#070f21] border border-white/8 hover:bg-[#0c1938] rounded-full pl-2 pr-4 py-1.5 text-white hover:border-purple-400/40 transition-all duration-200 cursor-pointer select-none outline-none",
            isSelectDisabled && "opacity-50 cursor-not-allowed pointer-events-none"
          )}
        >
          {!hasFailed && item?.logo ? (
            <div className="relative flex items-center justify-center h-6 w-6 rounded-full bg-[#030712] border border-white/10 overflow-hidden mr-2 shrink-0">
              <Image
                src={item.logo}
                alt={value}
                width={24}
                height={24}
                className="h-full w-full object-contain"
                onError={() => setFailedLogos((p) => ({ ...p, [value]: true }))}
              />
            </div>
          ) : (
            <div className={cn("h-2 w-2 rounded-full mr-2 shrink-0 ml-1.5", item?.dotColor || "bg-purple-400")} />
          )}
          <span className="font-bold text-xs tracking-wider uppercase text-slate-200">{value}</span>
          <ChevronDown
            className={cn(
              "h-4 w-4 text-slate-400 shrink-0 ml-1.5 transition-transform duration-200",
              isOpen && "rotate-180 text-white"
            )}
          />
        </button>

        {isOpen && (
          <div
            role="listbox"
            className="absolute top-full mt-2 left-0 z-50 min-w-[210px] bg-[#070f21] border border-white/10 rounded-xl shadow-[0_8px_32px_rgba(0,0,0,0.5)] p-1.5"
          >
            {SELECTABLE_EURC_CHAINS.map((c) => {
              const selected = c.name === value;
              return (
                <button
                  key={c.name}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  onClick={() => onChangeHandler(c.name)}
                  className={cn(
                    "flex items-center w-full px-2.5 py-2 text-xs font-semibold rounded-lg transition-colors text-left cursor-pointer",
                    selected
                      ? "bg-[#11244e] text-white font-bold border border-white/5"
                      : "text-slate-300 hover:bg-[#0d1b3a] hover:text-white"
                  )}
                >
                  <div className="relative flex items-center justify-center h-5 w-5 rounded-full bg-[#030712] border border-white/10 overflow-hidden mr-2.5 shrink-0">
                    <Image
                      src={c.logo}
                      alt={c.name}
                      width={20}
                      height={20}
                      className="h-full w-full object-contain"
                    />
                  </div>
                  <span>{c.name}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  const getPrimaryButtonLabel = () => {
    if (!isConnected) {
      return (
        <span className="flex items-center justify-center gap-2">
          <Wallet className="h-4 w-4" /> Connect EVM Wallet
        </span>
      );
    }
    if (stage === "complete") {
      return (
        <span className="flex items-center justify-center gap-2">
          <CheckCircle2 className="h-4 w-4" /> Bridge Another Amount
        </span>
      );
    }
    if (stage === "approving" || stage === "approvingFee") {
      return (
        <span className="flex items-center justify-center gap-2">
          <Loader2 className="h-4 w-4 animate-spin" /> Approving EURC TokenManager...
        </span>
      );
    }
    if (stage === "transferring") {
      return (
        <span className="flex items-center justify-center gap-2">
          <Loader2 className="h-4 w-4 animate-spin" /> Submitting CCTPx Transfer on {sourceChain}...
        </span>
      );
    }
    if (stage === "attesting") {
      return (
        <span className="flex items-center justify-center gap-2">
          <Loader2 className="h-4 w-4 animate-spin" /> Awaiting Circle IRIS Attestation...
        </span>
      );
    }
    if (stage === "forwarding") {
      return (
        <span className="flex items-center justify-center gap-2">
          <Loader2 className="h-4 w-4 animate-spin" /> Forwarding EURC to {destinationChain}...
        </span>
      );
    }
    if (isCheckingRoute) {
      return (
        <span className="flex items-center justify-center gap-2">
          <Loader2 className="h-4 w-4 animate-spin" /> Checking Circle CCTPx Registry...
        </span>
      );
    }
    if (isRouteUnavailable) return "Circle Registry Unavailable — Retry Check";
    if (isRouteUnsupported) return "Route Not Supported by CCTPx Registry";
    if (hasActiveRouteTransfer) return "Active EURC Transfer In-Flight";
    if (isSameChain) return "Invalid Route (Same Chain)";
    if (!isAmountPrecisionValid) return "Max 6 Decimal Places Allowed";
    if (!isValidAmount) return "Enter EURC Amount (Min 0.01)";
    if (isOverBalance) return "Insufficient EURC Balance";
    if (!isRecipientValid) return "Enter Valid Destination Recipient";
    if (isEstimating) {
      return (
        <span className="flex items-center justify-center gap-2">
          <Loader2 className="h-4 w-4 animate-spin" /> Fetching CCTPx Quote...
        </span>
      );
    }
    if (!estimate) return "Fetch Circle CCTPx Quote";
    if (isQuoteExpired) return "Quote Expired — Refresh CCTPx Quote";
    if (isInsufficientNativeFee) return `Insufficient ${sourceNativeSymbol} for Forwarding Fee`;
    return "Bridge EURC via CCTPx";
  };

  return (
    <div className="space-y-6">
      <Card className="border border-white/10 bg-[#060f24]/60 backdrop-blur-lg relative overflow-hidden shadow-[0_8px_32px_rgba(6,15,36,0.5)] w-full max-w-[500px] mx-auto">
        <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-purple-500 via-indigo-500 to-blue-500" />

        <CardHeader className="pb-4">
          <div className="flex items-center justify-between">
            <CardTitle className="text-lg font-bold text-white flex items-center gap-2">
              <Coins className="h-5 w-5 text-purple-400" />
              Bridge EURC
            </CardTitle>
            <Badge
              variant="outline"
              className="text-[10px] bg-purple-500/10 border-purple-500/30 text-purple-300 font-mono"
            >
              Circle CCTPx
            </Badge>
          </div>
          <CardDescription className="text-xs text-slate-400">
            Registry-verified EURC transfer via Circle CrossChainTokenService between Arc &amp; Base mainnets.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-4">
          {/* Refresh balances & route */}
          <div className="flex justify-end items-center gap-2 pr-1">
            <button
              type="button"
              onClick={() => {
                checkRouteAvailability(sourceChain, destinationChain, true);
                refreshBalances(sourceChain, destinationChain);
              }}
              disabled={isLoadingBalance || isCheckingRoute || isSelectDisabled}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/5 border border-white/10 hover:bg-white/10 text-slate-400 hover:text-white text-xs transition-all disabled:opacity-40 cursor-pointer"
            >
              <RefreshCw
                className={cn(
                  "h-3.5 w-3.5",
                  (isLoadingBalance || isCheckingRoute) && "animate-spin text-purple-400"
                )}
              />
              <span className="text-[11px] font-medium">Refresh</span>
            </button>
          </div>

          {/* Registry unavailable / unsupported state */}
          {isRouteUnavailable && routeResolution && (
            <div className="flex items-start gap-2.5 rounded-xl bg-amber-500/10 border border-amber-500/20 p-3.5 text-xs text-amber-300 leading-normal">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-400" />
              <div className="space-y-1.5">
                <p className="font-semibold">Circle CCTPx Registry Unavailable</p>
                <p className="text-slate-300">{routeResolution.reason}</p>
              </div>
            </div>
          )}

          {isRouteUnsupported && routeResolution && (
            <div className="flex items-start gap-2.5 rounded-xl bg-rose-500/10 border border-rose-500/20 p-3.5 text-xs text-rose-300 leading-normal">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-rose-400" />
              <div className="space-y-1">
                <p className="font-semibold">Unsupported EURC Route</p>
                <p>{routeResolution.reason}</p>
              </div>
            </div>
          )}

          {/* Source Card */}
          <div
            className={cn(
              "bg-[#070e1c] border rounded-2xl p-5 space-y-4 transition-all duration-200",
              isOverBalance || !isAmountPrecisionValid
                ? "border-rose-500/30 bg-rose-500/5"
                : "border-white/5 focus-within:border-purple-500/30"
            )}
          >
            <div className="flex justify-between items-center text-xs">
              <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">From</span>
              <div className="flex items-center gap-1.5 text-slate-500 font-mono">
                <span>Balance:</span>
                {isLoadingBalance ? (
                  <span className="h-3 w-12 animate-pulse rounded bg-white/10" />
                ) : (
                  <span className="text-slate-300 font-semibold">{sourceBalance}</span>
                )}
                <span>EURC</span>
                <button
                  type="button"
                  onClick={handleMaxClick}
                  disabled={isLoadingBalance || sourceBalanceAtomic <= BigInt(0) || isSelectDisabled}
                  className="ml-1.5 text-[10px] font-bold border px-1.5 py-0.5 rounded transition-all disabled:opacity-40 text-purple-300 hover:text-white hover:bg-purple-500/20 border-purple-500/30 cursor-pointer"
                >
                  MAX
                </button>
              </div>
            </div>

            <div className="flex justify-between items-center gap-3">
              {renderChainSelector(sourceChain, handleSelectSource, "source")}

              <div className="flex items-center gap-2.5 flex-1 justify-end">
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder="0.00"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  disabled={isSelectDisabled}
                  className="bg-transparent text-2xl font-bold font-mono text-white placeholder-slate-600 focus:outline-none w-full text-right"
                />
                <BridgeTokenSelector
                  selectedAsset={selectedAsset}
                  onSelectAsset={onAssetChange}
                  disabled={isSelectDisabled}
                />
              </div>
            </div>
          </div>

          {/* Swap Chain Button */}
          <div className="flex justify-center -my-3.5 relative z-10">
            <button
              type="button"
              onClick={handleSwapChains}
              disabled={isSelectDisabled}
              className="flex h-9 w-9 items-center justify-center rounded-full bg-[#070f21] border border-white/8 text-slate-400 hover:bg-white/[0.04] hover:text-white hover:border-purple-400/40 transition-all duration-200 cursor-pointer disabled:opacity-50"
              title="Swap chains"
            >
              <Globe className="h-4 w-4 text-purple-400" />
            </button>
          </div>

          {/* Destination Card */}
          <div className="bg-[#070e1c] border border-white/5 rounded-2xl p-5 space-y-4">
            <div className="flex justify-between items-center text-xs">
              <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">To</span>
              <div className="flex items-center gap-1.5 text-slate-500 font-mono">
                <span>Balance:</span>
                {isLoadingBalance ? (
                  <span className="h-3 w-12 animate-pulse rounded bg-white/10" />
                ) : (
                  <span className="text-slate-300 font-semibold">{destBalance}</span>
                )}
                <span>EURC</span>
              </div>
            </div>

            <div className="flex justify-between items-center gap-3">
              {renderChainSelector(destinationChain, handleSelectDestination, "destination")}

              <div className="flex items-center gap-2.5 flex-1 justify-end">
                <span className="text-2xl font-bold font-mono text-slate-300 text-right w-full block truncate">
                  {estimate ? estimate.estimatedOutput : isValidAmount ? amount.trim() : "0.00"}
                </span>
                <div className="flex items-center gap-1.5 bg-white/5 border border-white/8 rounded-full px-2.5 py-1 select-none shrink-0">
                  <Image
                    src="/tokens/eurc.png"
                    alt="EURC"
                    width={20}
                    height={20}
                    className="w-5 h-5 object-contain"
                  />
                  <span className="text-xs font-bold text-purple-200">EURC</span>
                </div>
              </div>
            </div>
          </div>

          {/* Custom Recipient Toggle */}
          <div className="space-y-2">
            <button
              type="button"
              onClick={() => {
                if (isSelectDisabled) return;
                if (isCustomRecipientOpen) {
                  setIsCustomRecipientOpen(false);
                  setRecipientAddress(address || "");
                } else {
                  setIsCustomRecipientOpen(true);
                }
              }}
              disabled={isSelectDisabled}
              className="flex items-center gap-1.5 text-xs text-slate-400 hover:text-white transition-colors cursor-pointer select-none py-0.5"
            >
              <ChevronDown
                className={cn(
                  "h-3.5 w-3.5 transition-transform duration-200",
                  isCustomRecipientOpen && "rotate-180 text-white"
                )}
              />
              <span className="font-medium">Send to a different address</span>
              {!isCustomRecipientOpen && address && (
                <span className="text-[11px] text-slate-500 font-mono ml-1">
                  (Default: {address.slice(0, 6)}...{address.slice(-4)})
                </span>
              )}
            </button>

            {isCustomRecipientOpen && (
              <div className="rounded-xl border border-white/5 bg-[#070e1c]/40 p-3.5 space-y-2">
                <label htmlFor="eurc-recipient-input" className="text-xs font-semibold text-slate-200 block">
                  Destination Recipient
                </label>
                <input
                  id="eurc-recipient-input"
                  type="text"
                  placeholder="0x..."
                  value={recipientAddress}
                  onChange={(e) => setRecipientAddress(e.target.value)}
                  disabled={isSelectDisabled}
                  className="w-full bg-[#040814]/80 border border-white/10 rounded-lg px-3 py-2 text-xs font-mono text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-purple-500/50"
                />
                {recipientAddress && !isRecipientValid && (
                  <p className="text-[10.5px] text-rose-400">
                    Invalid non-zero EVM address format.
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Amount & Fee Warnings */}
          {!isAmountPrecisionValid && (
            <div className="flex items-start gap-2.5 rounded-xl bg-rose-500/10 border border-rose-500/20 p-3 text-xs text-rose-400">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>EURC supports positive decimal amounts up to 6 decimal places.</span>
            </div>
          )}

          {isOverBalance && (
            <div className="flex items-start gap-2.5 rounded-xl bg-rose-500/10 border border-rose-500/20 p-3 text-xs text-rose-400">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>
                Insufficient EURC balance on {sourceChain}. Available: {sourceBalance} EURC.
              </span>
            </div>
          )}

          {isInsufficientNativeFee && estimate && (
            <div className="flex items-start gap-2.5 rounded-xl bg-rose-500/10 border border-rose-500/20 p-3 text-xs text-rose-400">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>
                Insufficient {sourceNativeSymbol} balance ({sourceNativeBalance} {sourceNativeSymbol}) to pay the CCTPx source-chain forwarding fee ({estimate.feeAmountFormatted} {estimate.feeTokenSymbol}).
              </span>
            </div>
          )}

          {/* Signed CCTPx Quote & Route Verification Panel */}
          {estimate && (
            <div className="rounded-2xl border border-purple-400/20 bg-gradient-to-br from-[#120d2c] via-[#0a1228] to-[#070e1c] p-4 space-y-3">
              <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-purple-400" />
                  <span className="text-xs font-bold text-white">Circle CCTPx Quote</span>
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className={cn(
                      "flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-mono border",
                      isQuoteExpired
                        ? "border-rose-500/30 bg-rose-500/10 text-rose-300"
                        : "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                    )}
                  >
                    <Clock className="h-3 w-3" />
                    {isQuoteExpired ? "Expired" : `${quoteSecondsRemaining ?? 0}s`}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      fetchQuote({
                        sourceChain,
                        destinationChain,
                        amount: amount.trim(),
                        recipientAddress: effectiveRecipient,
                      })
                    }
                    disabled={isEstimating || isSelectDisabled}
                    className="text-[11px] text-purple-300 hover:text-white underline cursor-pointer disabled:opacity-40"
                  >
                    Refresh
                  </button>
                </div>
              </div>

              <div className="space-y-1.5 text-xs">
                <div className="flex justify-between gap-4">
                  <span className="text-slate-400">Route</span>
                  <span className="font-mono text-slate-200">
                    {sourceChain} (Domain {currentSourceCfg.domain}) → {destinationChain} (Domain {currentDestCfg.domain})
                  </span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-slate-400">Estimated Output</span>
                  <span className="font-semibold text-white">{estimate.estimatedOutput} EURC</span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-slate-400">CCTPx Relay Fee ({estimate.isNativeFee ? "Source Native" : "ERC-20"})</span>
                  <span className="font-mono text-purple-200">
                    {estimate.feeAmountFormatted} {estimate.feeTokenSymbol}
                  </span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-slate-400">TokenManager Spender</span>
                  <span className="font-mono text-[11px] text-slate-300">
                    {estimate.tokenManagerAddress.slice(0, 6)}...{estimate.tokenManagerAddress.slice(-4)}
                  </span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-slate-400">CCTPx Token ID</span>
                  <span className="font-mono text-[11px] text-slate-400">
                    {estimate.tokenId.slice(0, 10)}...{estimate.tokenId.slice(-6)}
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* Primary Action CTA */}
          <Button
            type="button"
            disabled={
              !isConnected
                ? false
                : isExecutingStage ||
                  isCheckingRoute ||
                  isEstimating ||
                  (stage !== "complete" &&
                    !isRouteUnavailable &&
                    (isRouteUnsupported || hasActiveRouteTransfer || isFormInvalid))
            }
            onClick={() => {
              if (!isConnected) {
                if (availableConnector) {
                  connect({ connector: availableConnector });
                }
                return;
              }
              if (stage === "complete") {
                resetState();
                return;
              }
              if (isRouteUnavailable) {
                checkRouteAvailability(sourceChain, destinationChain, true);
                return;
              }
              if (!estimate || isQuoteExpired) {
                fetchQuote({
                  sourceChain,
                  destinationChain,
                  amount: amount.trim(),
                  recipientAddress: effectiveRecipient,
                });
                return;
              }
              startEurcBridge({
                sourceChain,
                destinationChain,
                amount: amount.trim(),
                recipientAddress: effectiveRecipient,
              });
            }}
            className="w-full h-14 text-sm font-extrabold tracking-wide text-white rounded-xl border border-white/10 bg-gradient-to-r from-purple-600 via-indigo-600 to-blue-600 hover:from-purple-500 hover:via-indigo-500 hover:to-blue-500 shadow-[0_8px_28px_rgba(109,93,252,0.32)] transition-all duration-300 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {getPrimaryButtonLabel()}
          </Button>

          {/* Error & Warnings */}
          {error && (
            <div className="text-xs text-rose-400 bg-rose-500/10 border border-rose-500/20 rounded-xl p-3 leading-normal">
              {error}
            </div>
          )}

          {warnings.length > 0 && (
            <div className="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/20 rounded-xl p-3 space-y-1">
              {warnings.map((w, i) => (
                <p key={i}>{w}</p>
              ))}
            </div>
          )}

          {/* Lifecycle Progress */}
          {stage !== "idle" && stage !== "estimating" && stage !== "ready" && (
            <div className="border-t border-white/5 pt-4 space-y-2 text-xs">
              <div className="flex items-center justify-between text-slate-400 font-semibold">
                <span>CCTPx Lifecycle</span>
                {forwardState && (
                  <Badge variant="outline" className="text-[10px] font-mono text-purple-300 border-purple-500/30">
                    {forwardState}
                  </Badge>
                )}
              </div>

              <div className="space-y-1.5 bg-[#070e1c]/50 border border-white/5 rounded-xl p-3">
                {[
                  { label: `1. Approve TokenManager on ${sourceChain}`, active: stage === "approving" || stage === "approvingFee", done: Boolean(approveTxHash) || ["transferring", "attesting", "forwarding", "complete"].includes(stage) },
                  { label: `2. Execute crossChainTransfer on ${sourceChain}`, active: stage === "transferring", done: Boolean(sourceTxHash) || ["attesting", "forwarding", "complete"].includes(stage) },
                  { label: "3. Circle IRIS Attestation", active: stage === "attesting", done: ["forwarding", "complete"].includes(stage) },
                  { label: `4. Circle Relayer Forward to ${destinationChain}`, active: stage === "forwarding", done: stage === "complete" },
                ].map((stepItem, idx) => (
                  <div
                    key={idx}
                    className={cn(
                      "flex items-center gap-2",
                      stepItem.active || stepItem.done ? "text-slate-200" : "text-slate-500 opacity-60"
                    )}
                  >
                    <div
                      className={cn(
                        "h-2 w-2 rounded-full",
                        stepItem.active
                          ? "bg-purple-400 animate-pulse"
                          : stepItem.done
                          ? "bg-emerald-400"
                          : "bg-slate-600"
                      )}
                    />
                    <span>{stepItem.label}</span>
                  </div>
                ))}
              </div>

              {sourceTxHash && (
                <div className="flex justify-between items-center bg-white/[0.02] border border-white/5 rounded-xl px-3 py-2">
                  <span className="text-slate-400">Source ({sourceChain})</span>
                  <a
                    href={getBridgeExplorerTxUrl(sourceChain, sourceTxHash)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-purple-300 hover:text-white font-mono flex items-center gap-1"
                  >
                    {sourceTxHash.slice(0, 8)}...{sourceTxHash.slice(-6)}
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              )}

              {destinationTxHash && (
                <div className="flex justify-between items-center bg-white/[0.02] border border-white/5 rounded-xl px-3 py-2">
                  <span className="text-slate-400">Destination ({destinationChain})</span>
                  <a
                    href={getBridgeExplorerTxUrl(destinationChain, destinationTxHash)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-emerald-300 hover:text-white font-mono flex items-center gap-1"
                  >
                    {destinationTxHash.slice(0, 8)}...{destinationTxHash.slice(-6)}
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              )}
            </div>
          )}

          {/* Non-custodial guarantee */}
          <div className="flex items-center justify-center gap-1.5 text-[11px] text-slate-500 pt-1">
            <Lock className="h-3 w-3 text-slate-500 shrink-0" />
            <span>Non-custodial EURC transfer via Circle CCTPx TokenRegistry &amp; CrossChainTokenService.</span>
          </div>
        </CardContent>
      </Card>

          {/* Pending / Recoverable EURC Transfers */}
      {isConnected && address && pendingTransfers.length > 0 && (
        <Card className="w-full max-w-[500px] mx-auto bg-[#040814]/90 border border-white/10 rounded-2xl">
          <CardHeader className="p-4 pb-2 border-b border-white/5">
            <CardTitle className="text-sm font-bold text-white flex items-center justify-between">
              <span>Pending / Retryable EURC Transfers</span>
              <Badge variant="outline" className="text-[10px] font-mono text-purple-300 border-purple-500/30">
                CCTPx
              </Badge>
            </CardTitle>
          </CardHeader>
          <CardContent className="p-4 space-y-2.5">
            {statusNotice && (
              <div className="text-xs text-slate-300 bg-white/[0.03] border border-white/10 rounded-lg p-2.5">
                {statusNotice}
              </div>
            )}
            {pendingTransfers.map((tx) => {
              const isCheckingThis = Boolean(checkingTransferIds[tx.id]);
              return (
                <div
                  key={tx.id}
                  className="bg-white/[0.02] border border-white/5 rounded-xl p-3 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="font-semibold text-slate-200">
                      {tx.sourceChain} → {tx.destinationChain} ·{" "}
                      <span className="text-purple-300 font-mono">{tx.amount} EURC</span>
                    </div>
                    <div className="text-[11px] text-slate-400 font-mono truncate">
                      {tx.sourceTxHash.slice(0, 10)}...{tx.sourceTxHash.slice(-8)} · {tx.status}
                      {tx.forwardState ? ` (${tx.forwardState})` : ""}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {tx.status === "Pending" && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={isExecutingStage || isCheckingThis}
                        onClick={() => checkPendingEurcTransferStatus(tx.id)}
                        className="h-7 text-xs border-white/15 text-slate-200 hover:bg-white/10 cursor-pointer"
                      >
                        {isCheckingThis ? (
                          <span className="flex items-center gap-1">
                            <Loader2 className="h-3 w-3 animate-spin" /> Checking
                          </span>
                        ) : (
                          "Check Status"
                        )}
                      </Button>
                    )}
                    {tx.supportsRetry && tx.rawResult && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={isExecutingStage || isCheckingThis}
                        onClick={() => retryFailedEurcBridge(tx.id)}
                        className="h-7 text-xs border-purple-500/30 text-purple-200 hover:bg-purple-500/20 cursor-pointer"
                      >
                        Retry Poll
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
