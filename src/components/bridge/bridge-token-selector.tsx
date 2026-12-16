"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { Check, ChevronDown } from "lucide-react";
import { BRIDGE_ASSETS, type BridgeAsset } from "@/config/bridge-assets";
import { cn } from "@/lib/utils";

export const BRIDGE_TOKEN_OPTIONS: Array<{
  asset: BridgeAsset;
  symbol: BridgeAsset;
  protocol: string;
  label: string;
  icon: string;
}> = [
  {
    asset: "USDC",
    symbol: "USDC",
    protocol: "CCTP V2",
    label: "USDC — CCTP V2",
    icon: BRIDGE_ASSETS.USDC.icon,
  },
  {
    asset: "EURC",
    symbol: "EURC",
    protocol: "CCTPx",
    label: "EURC — CCTPx",
    icon: BRIDGE_ASSETS.EURC.icon,
  },
];

interface BridgeTokenSelectorProps {
  selectedAsset: BridgeAsset;
  onSelectAsset?: (asset: BridgeAsset) => void;
  disabled?: boolean;
}

export function BridgeTokenSelector({
  selectedAsset,
  onSelectAsset,
  disabled = false,
}: BridgeTokenSelectorProps) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;

    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsOpen(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  const currentOption =
    BRIDGE_TOKEN_OPTIONS.find((opt) => opt.asset === selectedAsset) ?? BRIDGE_TOKEN_OPTIONS[0];

  const handleSelect = (asset: BridgeAsset) => {
    setIsOpen(false);
    if (asset !== selectedAsset && onSelectAsset) {
      onSelectAsset(asset);
    }
  };

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        type="button"
        data-testid="bridge-token-selector"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-label={`Select bridge token (current: ${currentOption.label})`}
        onClick={() => {
          if (disabled) return;
          setIsOpen((prev) => !prev);
        }}
        className={cn(
          "flex items-center gap-1.5 bg-white/5 hover:bg-white/10 border border-white/8 hover:border-primary/30 rounded-full pl-2.5 pr-2 py-1 select-none shrink-0 transition-all duration-200 cursor-pointer outline-none focus:ring-1 focus:ring-primary/50 focus:border-primary/50",
          selectedAsset === "EURC" && "hover:border-purple-400/40 focus:ring-purple-400/40 focus:border-purple-400/40",
          disabled && "opacity-50 cursor-not-allowed pointer-events-none"
        )}
      >
        <Image
          src={currentOption.icon}
          alt={currentOption.symbol}
          width={20}
          height={20}
          className="w-5 h-5 object-contain bg-transparent"
        />
        <span
          className={cn(
            "text-xs font-bold",
            selectedAsset === "EURC" ? "text-purple-200" : "text-slate-200"
          )}
        >
          {currentOption.symbol}
        </span>
        <ChevronDown
          className={cn(
            "h-3.5 w-3.5 text-slate-400 transition-transform duration-200",
            isOpen && "rotate-180 text-white"
          )}
        />
      </button>

      {isOpen && (
        <div
          role="listbox"
          data-testid="bridge-token-dropdown"
          aria-label="Bridge token options"
          className="absolute right-0 top-full mt-2 z-50 min-w-[210px] bg-[#070f21] border border-white/10 rounded-xl shadow-[0_8px_32px_rgba(0,0,0,0.5)] p-1.5"
        >
          {BRIDGE_TOKEN_OPTIONS.map((option) => {
            const isSelected = option.asset === selectedAsset;
            return (
              <button
                key={option.asset}
                type="button"
                role="option"
                data-testid={`bridge-token-option-${option.asset}`}
                aria-selected={isSelected}
                onClick={() => handleSelect(option.asset)}
                className={cn(
                  "flex items-center justify-between w-full px-2.5 py-2 text-xs font-semibold rounded-lg transition-colors text-left cursor-pointer whitespace-nowrap mb-0.5 last:mb-0",
                  isSelected
                    ? option.asset === "EURC"
                      ? "bg-purple-600/20 text-white font-bold border border-purple-400/30"
                      : "bg-[#11244e] text-white font-bold border border-white/10"
                    : "text-slate-300 hover:bg-[#0d1b3a] hover:text-white border border-transparent"
                )}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Image
                    src={option.icon}
                    alt={option.symbol}
                    width={18}
                    height={18}
                    className="w-4 h-4 object-contain shrink-0"
                  />
                  <span>{option.label}</span>
                </span>
                {isSelected && (
                  <Check
                    className={cn(
                      "h-3.5 w-3.5 ml-2 shrink-0",
                      option.asset === "EURC" ? "text-purple-300" : "text-indigo-300"
                    )}
                  />
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
