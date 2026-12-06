"use client";

import { History, ExternalLink, Wallet } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { SwapHistoryItem } from "@/hooks/use-swap";
import { ConnectWalletButton } from "@/components/wallet/connect-wallet-button";
import { cn } from "@/lib/utils";

interface SwapHistoryProps {
  swaps: SwapHistoryItem[];
  isConnected?: boolean;
}

export function SwapHistory({ swaps, isConnected = false }: SwapHistoryProps) {
  return (
    <Card className="border border-white/10 bg-[#060f24]/50 backdrop-blur-md">
      <CardHeader className="flex flex-row items-center justify-between border-b border-white/5 pb-4">
        <div className="flex items-center gap-2">
          <History className="h-4.5 w-4.5 text-purple-400" />
          <CardTitle className="text-base font-semibold">Swap History</CardTitle>
        </div>
        {isConnected && swaps.length > 0 && (
          <Badge variant="outline" className="text-xs">
            {swaps.length} Total
          </Badge>
        )}
      </CardHeader>
      <CardContent className="p-0">
        {!isConnected ? (
          <div className="flex flex-col items-center justify-center py-12 px-4 text-center">
            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-white/5 text-slate-400 border border-white/10">
              <Wallet className="h-6 w-6 text-purple-400" />
            </div>
            <h4 className="text-sm font-semibold text-white">Wallet not connected</h4>
            <p className="mt-1.5 text-xs text-slate-400 max-w-xs leading-5">
              Connect your wallet to view your transaction history.
            </p>
            <div className="mt-4">
              <ConnectWalletButton size="sm" />
            </div>
          </div>
        ) : swaps.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 px-4 text-center">
            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-white/5 text-slate-500 border border-white/8">
              <History className="h-6 w-6" />
            </div>
            <h4 className="text-sm font-semibold text-white">No swap transactions yet</h4>
            <p className="mt-1 text-xs text-slate-400 max-w-xs leading-5">
              Your swap transactions will appear here once executed on Arc Mainnet or Base Mainnet.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <div className="min-w-[600px] p-4 space-y-2">
              <div className="grid grid-cols-[1fr_1.5fr_1.5fr_1.5fr_1.2fr] px-4 mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <span>Chain</span>
                <span>From (Swapped)</span>
                <span>To (Received)</span>
                <span>Transaction Hash</span>
                <span>Date</span>
              </div>

              {/* Rows */}
              {swaps.map((tx) => {
                const isBaseMainnetTx = tx.network === "BaseMainnet";
                const isArcMainnetTx = tx.network === "ArcMainnet";
                const explorerUrl = isBaseMainnetTx
                  ? `https://basescan.org/tx/${tx.txHash}`
                  : isArcMainnetTx
                  ? `https://explorer.arc.io/tx/${tx.txHash}`
                  : `https://testnet.arcscan.app/tx/${tx.txHash}`;

                return (
                  <div
                    key={tx.id}
                    className="grid grid-cols-[1fr_1.5fr_1.5fr_1.5fr_1.2fr] items-center border border-white/5 px-4 py-3 text-xs text-white hover:bg-white/[0.02] rounded-xl transition-all"
                  >
                    <div>
                      <span className={cn(
                        "text-[10px] font-semibold px-2 py-0.5 rounded-full border",
                        isBaseMainnetTx
                          ? "bg-blue-500/10 text-blue-400 border-blue-500/20"
                          : isArcMainnetTx
                          ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20"
                          : "bg-purple-500/10 text-purple-400 border-purple-500/20"
                      )}>
                        {isBaseMainnetTx ? "Base Mainnet" : isArcMainnetTx ? "Arc Mainnet" : "Arc Testnet"}
                      </span>
                    </div>

                    <div className="font-semibold text-white">
                      {parseFloat(tx.amountIn).toLocaleString(undefined, {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 6,
                      })}{" "}
                      <span className={
                        tx.tokenIn === "USDC" ? "text-[#4f8cff]" :
                        tx.tokenIn === "EURC" ? "text-purple-400" :
                        tx.tokenIn === "ETH" ? "text-emerald-400" :
                        "text-amber-500"
                      }>
                        {tx.tokenIn}
                      </span>
                    </div>

                    <div className="font-semibold text-white">
                      {parseFloat(tx.amountOut).toLocaleString(undefined, {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 6,
                      })}{" "}
                      <span className={
                        tx.tokenOut === "USDC" ? "text-[#4f8cff]" :
                        tx.tokenOut === "EURC" ? "text-purple-400" :
                        tx.tokenOut === "ETH" ? "text-emerald-400" :
                        "text-amber-500"
                      }>
                        {tx.tokenOut}
                      </span>
                    </div>

                    <div>
                      {tx.txHash && (
                        <a
                          href={explorerUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-purple-400 hover:text-white flex items-center gap-1 transition-all font-mono"
                        >
                          {tx.txHash.slice(0, 8)}...{tx.txHash.slice(-6)}{" "}
                          <ExternalLink className="h-3 w-3 shrink-0" />
                        </a>
                      )}
                    </div>

                    <div className="text-slate-400">{tx.timestamp}</div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

