"use client";

import { useState, useEffect } from "react";

import { ConnectWalletButton } from "@/components/wallet/connect-wallet-button";
import { DisconnectWalletButton } from "@/components/wallet/disconnect-wallet-button";
import { NetworkStatus } from "@/components/wallet/network-status";
import { UnsupportedNetworkWarning } from "@/components/wallet/unsupported-network-warning";
import { WalletAddress } from "@/components/wallet/wallet-address";
import { useArcWallet } from "@/components/wallet/use-arc-wallet";

export function WalletPanel() {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);

  const { isConnected } = useArcWallet();

  if (!mounted) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <ConnectWalletButton />
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <NetworkStatus />
      
      {isConnected ? (
        <>
          <WalletAddress />
          <DisconnectWalletButton />
        </>
      ) : (
        <ConnectWalletButton />
      )}
    </div>
  );
}



export { UnsupportedNetworkWarning };
