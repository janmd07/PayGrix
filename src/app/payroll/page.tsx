"use client";

import { useState, useEffect, useMemo } from "react";
import {
  CalendarDays,
  CheckCircle2,
  Send,
  AlertCircle,
  History,
  ExternalLink,
  Copy,
  Check,
  Play,
  ArrowRight,
  ShieldCheck,
  Plus,
  Loader2,
  X,
  AlertOctagon,
  AlertTriangle,
  Lock,
  FileText,
  Key,
  TrendingUp,
  Coins,
  UsersRound,
  FileSpreadsheet
} from "lucide-react";
import { useAccount, useReadContract, useWriteContract, usePublicClient } from "wagmi";
import { formatUnits, isAddress, parseUnits, zeroAddress } from "viem";
import type { Address } from "viem";
import Link from "next/link";
import Image from "next/image";

import { AppShell } from "@/components/layout/app-shell";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { shortenAddress, useArcWallet } from "@/components/wallet/use-arc-wallet";
import { ConnectWalletButton } from "@/components/wallet/connect-wallet-button";
import {
  ARC_MAINNET_PAYROLL_CHAIN_ID,
  ARC_MAINNET_PAYROLL_CHAIN_NAME,
  ARC_MAINNET_PAYROLL_EXPLORER_URL,
  ARC_MAINNET_PAYROLL_USDC_ADDRESS,
  ARC_MAINNET_PAYROLL_CONTRACT_ADDRESS,
  isValidPayrollContractAddress,
  isPlaceholderContributorAddress,
  isLegacyTestnetBatch,
  getPayrollBatchNetworkLabel,
  getPayrollExplorerTxUrl,
} from "@/config/payroll-mainnet";
import {
  ensureArcMainnetNetwork,
  MinimalEIP1193Provider,
  parseChainId,
} from "@/lib/arc-mainnet-network";
import { arcMainnetPublicClient } from "@/lib/arc-mainnet-client";
import { cn } from "@/lib/utils";

const LEGACY_PAYROLL_STORAGE_PREFIXES = ["arc_contributors_", "arc_payroll_batches_"] as const;

function clearLegacyPayrollStorage() {
  try {
    if (localStorage.getItem("paygrix_payroll_legacy_cleanup_v1") === "done") return;
    const legacyKeys = Object.keys(localStorage).filter((key) =>
      LEGACY_PAYROLL_STORAGE_PREFIXES.some((prefix) => key.startsWith(prefix))
    );
    legacyKeys.forEach((key) => localStorage.removeItem(key));
    localStorage.setItem("paygrix_payroll_legacy_cleanup_v1", "done");
  } catch (error) {
    console.warn("[PayGrix] Could not clear legacy payroll data in this browser:", error);
  }
}

const ARC_MAINNET_PAYROLL_CONFIG = {
  id: ARC_MAINNET_PAYROLL_CHAIN_ID,
  name: ARC_MAINNET_PAYROLL_CHAIN_NAME,
  contractName: "ArcPayroll",
  contractAddress: ARC_MAINNET_PAYROLL_CONTRACT_ADDRESS,
  usdcAddress: ARC_MAINNET_PAYROLL_USDC_ADDRESS,
  explorerUrl: ARC_MAINNET_PAYROLL_EXPLORER_URL,
} as const;

const getExplorerTxUrl = (txHash?: string, chainId?: number) => {
  return getPayrollExplorerTxUrl(txHash, chainId);
};

type Contributor = {
  id: string;
  fullName: string;
  walletAddress: string;
  role: string;
  salaryAmount: number;
  status: "Active" | "Suspended";
  startDate?: string;
  frequency?: "Weekly" | "Monthly";
  payoutDay?: number | string;
};

type PayrollBatch = {
  id: string;
  creatorAddress?: string;
  month: string;
  recipientsCount: number;
  totalAmount: number;
  status: "Draft" | "Pending" | "Approved" | "Paid" | "Partially Paid";
  createdAt: string;
  submittedAt?: string;
  approvedAt?: string;
  executedAt?: string;
  type?: "Weekly" | "Monthly";
  period?: string;
  weekStart?: string;
  weekEnd?: string;
  chainId?: number;
  network?: string;
  contributors: {
    id: string;
    fullName: string;
    walletAddress: string;
    role: string;
    salaryAmount: number;
    status?: "Awaiting" | "Pending" | "Paid" | "Failed";
    txHash?: string;
    errorMsg?: string;
    frequency?: "Weekly" | "Monthly";
    scheduledDate?: string;
  }[];
};

const ERC20_ABI = [
  {
    name: "balanceOf",
    type: "function",
    stateMutability: "view",
    inputs: [{ name: "account", type: "address" }],
    outputs: [{ name: "balance", type: "uint256" }],
  },
  {
    name: "allowance",
    type: "function",
    stateMutability: "view",
    inputs: [
      { name: "owner", type: "address" },
      { name: "spender", type: "address" }
    ],
    outputs: [{ name: "remaining", type: "uint256" }],
  },
  {
    name: "approve",
    type: "function",
    stateMutability: "nonpayable",
    inputs: [
      { name: "spender", type: "address" },
      { name: "value", type: "uint256" }
    ],
    outputs: [{ name: "success", type: "bool" }],
  }
] as const;

const PAYROLL_ABI = [
  {
    name: "batchPayEmployees",
    type: "function",
    stateMutability: "nonpayable",
    inputs: [
      { name: "recipients", type: "address[]" },
      { name: "amounts", type: "uint256[]" }
    ],
    outputs: []
  },
  {
    name: "getUsdcToken",
    type: "function",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "address" }]
  },
  {
    name: "paused",
    type: "function",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "bool" }]
  }
] as const;

const generateMonthOptions = () => {
  const monthNames = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December"
  ];
  const currentYear = new Date().getFullYear();
  const endYear = Math.max(currentYear + 1, 2027);
  const options: string[] = [];
  for (let y = 2026; y <= endYear; y++) {
    const startMonth = y === 2026 ? 4 : 0; // May 2026 onwards
    for (let m = startMonth; m < 12; m++) {
      options.push(`${monthNames[m]} ${y}`);
    }
  }
  return options;
};

const MONTH_OPTIONS = generateMonthOptions();

const generateWeeklyPeriods = (year: number) => {
  const periods: { startStr: string; endStr: string; label: string }[] = [];
  let currentStart = new Date(year, 0, 1, 0, 0, 0);
  const endYearLimit = new Date(year, 11, 31, 23, 59, 59);

  const formatPeriodDate = (d: Date) => {
    const day = String(d.getDate()).padStart(2, "0");
    const monthNames = [
      "January", "February", "March", "April", "May", "June",
      "July", "August", "September", "October", "November", "December"
    ];
    return `${day} ${monthNames[d.getMonth()]} ${d.getFullYear()}`;
  };

  while (currentStart <= endYearLimit) {
    const currentEnd = new Date(currentStart);
    currentEnd.setDate(currentStart.getDate() + 6);

    const label = `${formatPeriodDate(currentStart)} - ${formatPeriodDate(currentEnd)}`;
    periods.push({
      startStr: currentStart.toISOString().split("T")[0],
      endStr: currentEnd.toISOString().split("T")[0],
      label
    });

    const nextStart = new Date(currentEnd);
    nextStart.setDate(currentEnd.getDate() + 1);
    currentStart = nextStart;
  }
  return periods;
};

// Helper for user avatars
const getInitials = (name: string) => {
  return name
    .split(" ")
    .map((n) => n[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
};

export default function PayrollPage() {
  const [mounted, setMounted] = useState(false);
  const { connector } = useAccount();
  const {
    isConnected,
    address,
    switchToArcMainnetAsync,
    isSwitching,
    chainId,
  } = useArcWallet();
  const [isNetworkSettingUp, setIsNetworkSettingUp] = useState(false);

  const handleSwitchToArcMainnet = async () => {
    setPayoutError(null);
    setError(null);
    setIsNetworkSettingUp(true);
    try {
      const provider = (await connector?.getProvider?.()) as MinimalEIP1193Provider | undefined;
      if (provider && typeof provider.request === "function") {
        const res = await ensureArcMainnetNetwork(provider);
        if (!res.success) {
          setPayoutError(res.error || "Please switch your wallet to Arc Mainnet (Chain ID 5042).");
          return;
        }
      } else if (switchToArcMainnetAsync) {
        await switchToArcMainnetAsync();
      }
    } catch (err) {
      console.warn("Arc Mainnet switch dismissed:", err);
    } finally {
      setIsNetworkSettingUp(false);
    }
  };

  const [storageError, setStorageError] = useState(false);
  const [contributors, setContributors] = useState<Contributor[]>([]);
  const [batches, setBatches] = useState<PayrollBatch[]>([]);
  const [activeBatchId, setActiveBatchId] = useState<string | null>(null);

  // Tab states for single card unified generator
  const [activeGeneratorTab, setActiveGeneratorTab] = useState<"monthly" | "weekly">("monthly");

  // Selection/form states
  const currentMonthYear = new Date().toLocaleDateString("en-US", { month: "long", year: "numeric" });
  const defaultMonth = MONTH_OPTIONS.includes(currentMonthYear) ? currentMonthYear : MONTH_OPTIONS[0];
  const [selectedMonth, setSelectedMonth] = useState(defaultMonth);
  const [weeklyPeriods, setWeeklyPeriods] = useState<{ startStr: string; endStr: string; label: string }[]>([]);
  const [selectedWeeklyPeriodIndex, setSelectedWeeklyPeriodIndex] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Modal & Payout Execution States
  const [isPayoutModalOpen, setIsPayoutModalOpen] = useState(false);
  const [isExecuting, setIsExecuting] = useState(false);
  const [currentExecutionIndex, setCurrentExecutionIndex] = useState(-1);
  const [payoutError, setPayoutError] = useState<string | null>(null);

  // Mainnet Contract & Preflight Verification States
  const [contractVerification, setContractVerification] = useState<{
    status: "checking" | "verified" | "not_configured" | "not_deployed" | "mismatch" | "paused" | "error";
    message: string;
  }>({
    status: isValidPayrollContractAddress(ARC_MAINNET_PAYROLL_CONFIG.contractAddress)
      ? "checking"
      : "not_configured",
    message: isValidPayrollContractAddress(ARC_MAINNET_PAYROLL_CONFIG.contractAddress)
      ? "Verifying contract on Arc Mainnet..."
      : "Pending Deployment",
  });

  const [preflightStatus, setPreflightStatus] = useState<{
    state: "idle" | "checking" | "passed" | "failed";
    message: string;
    allowanceSufficient: boolean;
  }>({
    state: "idle",
    message: "",
    allowanceSufficient: false,
  });

  // Copy state
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Disable buttons logic during active operations
  const isActionPending = isExecuting || isSwitching || isNetworkSettingUp;

  const activeChainConfig = ARC_MAINNET_PAYROLL_CONFIG;
  const activeChainId = activeChainConfig.id;
  const activeUsdcAddress = activeChainConfig.usdcAddress;
  const activePayrollAddress = activeChainConfig.contractAddress;
  const isContractConfigured = isValidPayrollContractAddress(activePayrollAddress);
  const isWalletOnSelectedChain = isConnected && chainId === activeChainId;

  // Verify ArcPayroll contract bytecode, USDC token binding, and pause state read-only
  useEffect(() => {
    let cancelled = false;
    async function verifyContractOnMainnet() {
      if (!isValidPayrollContractAddress(activePayrollAddress)) {
        if (!cancelled) {
          setContractVerification({
            status: "not_configured",
            message: "Pending Deployment",
          });
        }
        return;
      }

      if (!cancelled) {
        setContractVerification({
          status: "checking",
          message: "Verifying on Arc Mainnet...",
        });
      }

      try {
        const bytecode = await arcMainnetPublicClient.getCode({
          address: activePayrollAddress,
        });
        if (!bytecode || bytecode === "0x") {
          if (!cancelled) {
            setContractVerification({
              status: "not_deployed",
              message: "Not Deployed on Arc Mainnet",
            });
          }
          return;
        }

        const [configuredUsdc, isPaused] = await Promise.all([
          arcMainnetPublicClient.readContract({
            address: activePayrollAddress,
            abi: PAYROLL_ABI,
            functionName: "getUsdcToken",
          }),
          arcMainnetPublicClient.readContract({
            address: activePayrollAddress,
            abi: PAYROLL_ABI,
            functionName: "paused",
          }),
        ]);

        if (configuredUsdc.toLowerCase() !== activeUsdcAddress.toLowerCase()) {
          if (!cancelled) {
            setContractVerification({
              status: "mismatch",
              message: "USDC Token Mismatch",
            });
          }
          return;
        }

        if (isPaused) {
          if (!cancelled) {
            setContractVerification({
              status: "paused",
              message: "Contract Paused",
            });
          }
          return;
        }

        if (!cancelled) {
          setContractVerification({
            status: "verified",
            message: "Deployed & Verified",
          });
        }
      } catch {
        if (!cancelled) {
          setContractVerification({
            status: "error",
            message: "RPC Verification Unavailable",
          });
        }
      }
    }

    verifyContractOnMainnet();
    return () => {
      cancelled = true;
    };
  }, [activePayrollAddress, activeUsdcAddress]);

  // Wagmi wallet read/write hooks
  const {
    data: usdcBalance,
    refetch: refetchUsdc,
    error: usdcBalanceError,
    isError: isUsdcBalanceError
  } = useReadContract({
    address: activeUsdcAddress,
    abi: ERC20_ABI,
    functionName: "balanceOf",
    chainId: activeChainId,
    args: isWalletOnSelectedChain && address ? [address] : undefined,
    query: {
      enabled: isWalletOnSelectedChain && !!address,
    }
  });

  const {
    refetch: refetchAllowance,
    error: usdcAllowanceError,
    isError: isUsdcAllowanceError
  } = useReadContract({
    address: activeUsdcAddress,
    abi: ERC20_ABI,
    functionName: "allowance",
    chainId: activeChainId,
    args: isWalletOnSelectedChain && isContractConfigured && address
      ? [address, activePayrollAddress as Address]
      : undefined,
    query: {
      enabled: isWalletOnSelectedChain && isContractConfigured && !!address,
    }
  });

  const { writeContractAsync } = useWriteContract();
  const publicClient = usePublicClient({ chainId: activeChainId });

  useEffect(() => {
    if (isUsdcBalanceError && usdcBalanceError) {
      console.error("[DEBUG ERROR] [useReadContract - balanceOf] failed. Exact Function: balanceOf. Complete Error Object:", usdcBalanceError);
    }
  }, [isUsdcBalanceError, usdcBalanceError, address, isWalletOnSelectedChain]);

  useEffect(() => {
    if (isUsdcAllowanceError && usdcAllowanceError) {
      console.error("[DEBUG ERROR] [useReadContract - allowance] failed. Exact Function: allowance. Complete Error Object:", usdcAllowanceError);
    }
  }, [isUsdcAllowanceError, usdcAllowanceError, address, isWalletOnSelectedChain]);

  useEffect(() => {
    clearLegacyPayrollStorage();
    setMounted(true);
    // Generate weekly periods for current year
    const currentYear = new Date().getFullYear();
    const periods = generateWeeklyPeriods(currentYear);
    setWeeklyPeriods(periods);

    // Default to the period containing today's date
    const today = new Date().toISOString().split("T")[0];
    const foundIndex = periods.findIndex(
      (p) => today >= p.startStr && today <= p.endStr
    );
    setSelectedWeeklyPeriodIndex(foundIndex !== -1 ? foundIndex : 0);
  }, []);

  useEffect(() => {
    if (!address) {
      setContributors([]);
      setBatches([]);
      setActiveBatchId(null);
      return;
    }

    const normalizedAddress = address.toLowerCase();

    // Load contributors scoped to connected wallet
    const storedContributors = localStorage.getItem(`arc_contributors_${normalizedAddress}`);
    if (storedContributors) {
      try {
        setContributors(JSON.parse(storedContributors));
      } catch {
        setContributors([]);
        setStorageError(true);
      }
    } else {
      setContributors([]);
    }

    // Load payroll batches scoped to connected wallet
    const storedBatches = localStorage.getItem(`arc_payroll_batches_${normalizedAddress}`);
    if (storedBatches) {
      try {
        const parsed = JSON.parse(storedBatches);
        setBatches(parsed);
        if (parsed.length > 0) {
          setActiveBatchId(parsed[0].id);
        } else {
          setActiveBatchId(null);
        }
      } catch {
        setBatches([]);
        setActiveBatchId(null);
        setStorageError(true);
      }
    } else {
      setBatches([]);
      setActiveBatchId(null);
    }
  }, [address]);

  const saveBatches = (newBatches: PayrollBatch[]) => {
    setBatches(newBatches);
    if (address) {
      localStorage.setItem(`arc_payroll_batches_${address.toLowerCase()}`, JSON.stringify(newBatches));
    }
  };

  const handleCopy = (id: string, copyAddress: string) => {
    navigator.clipboard.writeText(copyAddress);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  // 1. OVERVIEW STATISTICS CALCULATIONS (useMemo) — Arc Mainnet payouts only
  const stats = useMemo(() => {
    let paidSum = 0;
    const uniqueWallets = new Set<string>();
    let runs = 0;
    let successTransfers = 0;
    let failedTransfers = 0;

    batches.forEach((b) => {
      if (b.chainId !== ARC_MAINNET_PAYROLL_CHAIN_ID) return;
      const isExecuted = b.status === "Paid" || b.status === "Partially Paid" || b.executedAt;
      if (isExecuted) {
        runs++;
      }
      b.contributors.forEach((c) => {
        if (c.status === "Paid") {
          paidSum += c.salaryAmount;
          uniqueWallets.add(c.walletAddress.toLowerCase());
          successTransfers++;
        } else if (c.status === "Failed") {
          failedTransfers++;
        }
      });
    });

    const totalAttempts = successTransfers + failedTransfers;
    const successRate = totalAttempts > 0 ? (successTransfers / totalAttempts) * 100 : 100;

    return {
      totalUsdcPaid: paidSum,
      contributorsPaidCount: uniqueWallets.size,
      payrollRunsCount: runs,
      successRate
    };
  }, [batches]);

  // 7. LIVE ACTIVITY CALCULATIONS (useMemo)
  const liveActivities = useMemo(() => {
    const list: {
      id: string;
      contributorName: string;
      role: string;
      amount: number;
      date: string;
      txHash?: string;
      chainId?: number;
      isTestnet: boolean;
    }[] = [];
    batches.forEach((b) => {
      const dateVal = b.executedAt || b.approvedAt || b.createdAt;
      const isTestnet = isLegacyTestnetBatch(b);
      b.contributors.forEach((c) => {
        if (c.status === "Paid") {
          list.push({
            id: `${b.id}-${c.id || c.walletAddress}`,
            contributorName: c.fullName,
            role: c.role,
            amount: c.salaryAmount,
            date: dateVal,
            txHash: c.txHash,
            chainId: b.chainId,
            isTestnet,
          });
        }
      });
    });

    return list
      .sort((a, b) => {
        const timeA = new Date(a.date).getTime();
        const timeB = new Date(b.date).getTime();
        if (isNaN(timeA) || isNaN(timeB)) return 0;
        return timeB - timeA;
      })
      .slice(0, 4);
  }, [batches]);

  // Generate Monthly Batch
  const handleGenerateMonthlyBatch = (e: React.FormEvent) => {
    e.preventDefault();
    if (isActionPending) return;
    setError(null);
    setSuccess(null);

    const MONTH_NAMES = [
      "January", "February", "March", "April", "May", "June",
      "July", "August", "September", "October", "November", "December"
    ];
    const [monthName, yearStr] = selectedMonth.split(" ");
    const monthIndex = MONTH_NAMES.indexOf(monthName);
    const year = parseInt(yearStr);

    const refDate = new Date(year, monthIndex + 1, 0);
    const batchName = `Monthly Run - ${selectedMonth}`;

    const duplicateExists = batches.some(b =>
      (b.type === "Monthly" && b.period === selectedMonth) ||
      b.month === batchName
    );
    if (duplicateExists) {
      setError(`A monthly payroll batch for ${selectedMonth} already exists.`);
      return;
    }

    const activeContributors = contributors.filter(
      c => c.status === "Active" && (c.frequency === "Monthly" || !c.frequency)
    );
    if (activeContributors.length === 0) {
      setError("No active monthly contributors found in directory. Please add active contributors first.");
      return;
    }

    const formatLocalDate = (date: Date) => {
      return date.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric"
      });
    };

    const getDueDate = (c: Contributor): Date | null => {
      const start = new Date((c.startDate || "2026-06-01") + "T00:00:00");
      if (start > refDate) {
        return null;
      }

      const scheduled = new Date(refDate.getFullYear(), refDate.getMonth(), Number(c.payoutDay || 1));
      if (scheduled <= refDate) {
        if (scheduled >= start) return scheduled;
      } else {
        const prevScheduled = new Date(refDate.getFullYear(), refDate.getMonth() - 1, Number(c.payoutDay || 1));
        if (prevScheduled >= start) return prevScheduled;
      }
      return null;
    };

    const dueContributorsData = activeContributors
      .map(c => ({ c, dueDate: getDueDate(c) }))
      .filter((item): item is { c: Contributor; dueDate: Date } => item.dueDate !== null);

    if (dueContributorsData.length === 0) {
      setError("No contributors are due for this payroll period.");
      return;
    }

    if (dueContributorsData.some((item) => isPlaceholderContributorAddress(item.c.walletAddress))) {
      setError("One or more due contributors have placeholder demo wallet addresses. Update or remove them in Contributors before generating a Mainnet payroll batch.");
      return;
    }

    const totalAmount = dueContributorsData.reduce((sum, item) => sum + item.c.salaryAmount, 0);

    const timestamp = new Date().toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit"
    });

    const newBatch: PayrollBatch = {
      id: `batch-${Date.now()}`,
      creatorAddress: address?.toLowerCase(),
      month: batchName,
      recipientsCount: dueContributorsData.length,
      totalAmount,
      status: "Draft",
      createdAt: timestamp,
      type: "Monthly",
      period: selectedMonth,
      chainId: activeChainConfig.id,
      network: activeChainConfig.name,
      contributors: dueContributorsData.map(item => ({
        id: item.c.id,
        fullName: item.c.fullName,
        walletAddress: item.c.walletAddress,
        role: item.c.role,
        salaryAmount: item.c.salaryAmount,
        status: "Awaiting" as const,
        frequency: item.c.frequency || "Monthly",
        scheduledDate: formatLocalDate(item.dueDate)
      }))
    };

    const updatedBatches = [newBatch, ...batches];
    saveBatches(updatedBatches);
    setActiveBatchId(newBatch.id);
    setSuccess(`Successfully generated Draft payroll batch for ${selectedMonth}.`);
  };

  // Generate Weekly Batch
  const handleGenerateWeeklyBatch = (e: React.FormEvent) => {
    e.preventDefault();
    if (isActionPending) return;
    setError(null);
    setSuccess(null);

    if (weeklyPeriods.length === 0) {
      setError("Weekly periods are not initialized.");
      return;
    }

    const selectedPeriod = weeklyPeriods[selectedWeeklyPeriodIndex];
    if (!selectedPeriod) {
      setError("Selected weekly period is invalid.");
      return;
    }

    const start = new Date(selectedPeriod.startStr + "T00:00:00");
    const end = new Date(selectedPeriod.endStr + "T00:00:00");
    const batchName = `Weekly Run - ${selectedPeriod.label.replace(" - ", " to ")}`;

    const duplicateExists = batches.some(b =>
      (b.type === "Weekly" && b.period === selectedPeriod.label) ||
      b.month === batchName
    );
    if (duplicateExists) {
      setError(`A weekly payroll batch for ${selectedPeriod.label} already exists.`);
      return;
    }

    const activeContributors = contributors.filter(
      c => c.status === "Active" && c.frequency === "Weekly"
    );
    if (activeContributors.length === 0) {
      setError("No active weekly contributors found in directory. Please add active contributors first.");
      return;
    }

    const formatLocalDate = (date: Date) => {
      return date.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric"
      });
    };

    const getWeeklyDueDateInRange = (c: Contributor): Date | null => {
      const contributorStart = new Date((c.startDate || "2026-05-01") + "T00:00:00");

      const weekdays: Record<string, number> = {
        Sunday: 0, Monday: 1, Tuesday: 2, Wednesday: 3, Thursday: 4, Friday: 5, Saturday: 6
      };
      const targetDay = weekdays[c.payoutDay || "Friday"] ?? 5;

      let scheduled: Date | null = null;
      const curr = new Date(start);
      for (let i = 0; i < 7; i++) {
        if (curr.getDay() === targetDay) {
          scheduled = new Date(curr);
          break;
        }
        curr.setDate(curr.getDate() + 1);
      }

      if (scheduled && scheduled >= contributorStart && scheduled <= end) {
        return scheduled;
      }
      return null;
    };

    const dueContributorsData = activeContributors
      .map(c => ({ c, dueDate: getWeeklyDueDateInRange(c) }))
      .filter((item): item is { c: Contributor; dueDate: Date } => item.dueDate !== null);

    if (dueContributorsData.length === 0) {
      setError("No contributors are due for this payroll period.");
      return;
    }

    if (dueContributorsData.some((item) => isPlaceholderContributorAddress(item.c.walletAddress))) {
      setError("One or more due contributors have placeholder demo wallet addresses. Update or remove them in Contributors before generating a Mainnet payroll batch.");
      return;
    }

    const totalAmount = dueContributorsData.reduce((sum, item) => sum + item.c.salaryAmount, 0);

    const timestamp = new Date().toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit"
    });

    const newBatch: PayrollBatch = {
      id: `batch-${Date.now()}`,
      creatorAddress: address?.toLowerCase(),
      month: batchName,
      recipientsCount: dueContributorsData.length,
      totalAmount,
      status: "Draft",
      createdAt: timestamp,
      type: "Weekly",
      period: selectedPeriod.label,
      weekStart: selectedPeriod.startStr,
      weekEnd: selectedPeriod.endStr,
      chainId: activeChainConfig.id,
      network: activeChainConfig.name,
      contributors: dueContributorsData.map(item => ({
        id: item.c.id,
        fullName: item.c.fullName,
        walletAddress: item.c.walletAddress,
        role: item.c.role,
        salaryAmount: item.c.salaryAmount,
        status: "Awaiting" as const,
        frequency: "Weekly",
        scheduledDate: formatLocalDate(item.dueDate)
      }))
    };

    const updatedBatches = [newBatch, ...batches];
    saveBatches(updatedBatches);
    setActiveBatchId(newBatch.id);
    setSuccess(`Successfully generated Draft payroll batch for ${selectedPeriod.label}.`);
  };

  // Advance pipeline status
  const handleAdvanceStatus = (batchId: string, nextStatus: "Pending" | "Approved") => {
    if (isActionPending) return;
    setError(null);
    setSuccess(null);

    const timestamp = new Date().toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit"
    });

    const updated = batches.map(b => {
      if (b.id === batchId) {
        return {
          ...b,
          status: nextStatus,
          submittedAt: nextStatus === "Pending" ? timestamp : b.submittedAt,
          approvedAt: nextStatus === "Approved" ? timestamp : b.approvedAt
        };
      }
      return b;
    });

    saveBatches(updated);
    setSuccess(`Payroll batch advanced to ${nextStatus}.`);
  };

  // Read-only Mainnet safety preflight (network, token, contract, balance, allowance, simulation)
  const runMainnetPreflight = async (batch: PayrollBatch): Promise<{
    ok: boolean;
    error?: string;
    allowanceSufficient: boolean;
    needsApproval: boolean;
    totalAmountUnits: bigint;
    recipients: Address[];
    amounts: bigint[];
  }> => {
    const emptyFail = (errorMessage: string) => ({
      ok: false,
      error: errorMessage,
      allowanceSufficient: false,
      needsApproval: false,
      totalAmountUnits: BigInt(0),
      recipients: [] as Address[],
      amounts: [] as bigint[],
    });

    try {
      if (!isConnected || !address) {
        return emptyFail("Please connect your wallet to execute Arc Mainnet payroll.");
      }

      if (batch.creatorAddress && batch.creatorAddress.toLowerCase() !== address.toLowerCase()) {
        return emptyFail("Unauthorized: Connected wallet does not match the batch creator wallet.");
      }

      if (isLegacyTestnetBatch(batch)) {
        return emptyFail("Historical Testnet batches cannot be executed on Arc Mainnet. Generate a new Arc Mainnet batch.");
      }

      if (!batch.contributors || batch.contributors.length === 0) {
        return emptyFail("No contributors found in the selected batch.");
      }

      if (batch.contributors.some((c) => isPlaceholderContributorAddress(c.walletAddress))) {
        return emptyFail("Batch contains placeholder demo wallet addresses. Update contributors before executing Mainnet payouts.");
      }

      if (
        batch.contributors.some(
          (c) =>
            !isAddress(c.walletAddress) ||
            c.walletAddress.toLowerCase() === zeroAddress ||
            !Number.isFinite(c.salaryAmount) ||
            c.salaryAmount <= 0
        )
      ) {
        return emptyFail("Batch contains an invalid recipient address or non-positive salary amount.");
      }

      if (chainId !== ARC_MAINNET_PAYROLL_CHAIN_ID) {
        return emptyFail("Please switch your wallet network to Arc Mainnet (Chain ID 5042).");
      }

      // Double-check live EIP-1193 provider chainId to prevent stale-state Testnet execution
      try {
        const provider = (await connector?.getProvider?.()) as MinimalEIP1193Provider | undefined;
        if (provider && typeof provider.request === "function") {
          const providerHex = await provider.request({ method: "eth_chainId" });
          const providerChainId = parseChainId(providerHex);
          if (providerChainId !== ARC_MAINNET_PAYROLL_CHAIN_ID) {
            return emptyFail(
              `Wallet provider is on chain ID ${providerChainId ?? "unknown"}. Switch to Arc Mainnet (5042) before executing.`
            );
          }
        }
      } catch {
        return emptyFail("Could not verify active wallet network via provider.");
      }

      if (activeUsdcAddress.toLowerCase() !== "0x3600000000000000000000000000000000000000") {
        return emptyFail("Invalid Arc Mainnet USDC token configuration.");
      }

      if (!isValidPayrollContractAddress(activePayrollAddress)) {
        return emptyFail("ArcPayroll contract is not yet deployed/configured for Arc Mainnet.");
      }

      const readClient = publicClient ?? arcMainnetPublicClient;
      const recipients = batch.contributors.map((c) => c.walletAddress as Address);
      const amounts: bigint[] = [];

      for (const c of batch.contributors) {
        const rawSalary = String(c.salaryAmount).trim();
        if (!/^\d+(\.\d{1,6})?$/.test(rawSalary)) {
          return emptyFail(
            `Invalid salary precision for ${c.fullName || c.walletAddress}. USDC supports positive decimal amounts up to 6 decimal places.`
          );
        }

        let parsedAmount: bigint;
        try {
          parsedAmount = parseUnits(rawSalary, 6);
        } catch (parseErr: unknown) {
          const msg = parseErr instanceof Error ? parseErr.message : "Invalid salary decimal format.";
          return emptyFail(`Invalid salary amount for ${c.fullName || c.walletAddress}: ${msg}`);
        }

        if (parsedAmount <= BigInt(0)) {
          return emptyFail(`Salary amount for ${c.fullName || c.walletAddress} must be greater than zero USDC base units.`);
        }

        amounts.push(parsedAmount);
      }

      const totalAmountUnits = amounts.reduce((sum, current) => sum + current, BigInt(0));

      // Verify contract deployment, USDC binding, and pause state
      const bytecode = await readClient.getCode({ address: activePayrollAddress });
      if (!bytecode || bytecode === "0x") {
        return emptyFail(`No ArcPayroll contract bytecode found at ${activePayrollAddress} on Arc Mainnet.`);
      }

      const [configuredUsdc, isPaused] = await Promise.all([
        readClient.readContract({
          address: activePayrollAddress,
          abi: PAYROLL_ABI,
          functionName: "getUsdcToken",
        }),
        readClient.readContract({
          address: activePayrollAddress,
          abi: PAYROLL_ABI,
          functionName: "paused",
        }),
      ]);

      if (configuredUsdc.toLowerCase() !== activeUsdcAddress.toLowerCase()) {
        return emptyFail(`ArcPayroll USDC mismatch (${configuredUsdc}). Expected ${activeUsdcAddress}.`);
      }

      if (isPaused) {
        return emptyFail("ArcPayroll contract is currently paused.");
      }

      // Verify live on-chain balance & allowance
      const [liveBalance, liveAllowance] = await Promise.all([
        readClient.readContract({
          address: activeUsdcAddress,
          abi: ERC20_ABI,
          functionName: "balanceOf",
          args: [address],
        }),
        readClient.readContract({
          address: activeUsdcAddress,
          abi: ERC20_ABI,
          functionName: "allowance",
          args: [address, activePayrollAddress],
        }),
      ]);

      if (liveBalance < totalAmountUnits) {
        return emptyFail(
          `Insufficient Arc Mainnet USDC balance. Have ${formatUnits(liveBalance, 6)} USDC, need ${formatUnits(totalAmountUnits, 6)} USDC.`
        );
      }

      const allowanceSufficient = liveAllowance >= totalAmountUnits;

      // Simulate transaction (approve if allowance is insufficient, otherwise batchPayEmployees)
      if (!allowanceSufficient) {
        await readClient.simulateContract({
          account: address,
          address: activeUsdcAddress,
          abi: ERC20_ABI,
          functionName: "approve",
          args: [activePayrollAddress, totalAmountUnits],
        });
      } else {
        await readClient.simulateContract({
          account: address,
          address: activePayrollAddress,
          abi: PAYROLL_ABI,
          functionName: "batchPayEmployees",
          args: [recipients, amounts],
        });
      }

      return {
        ok: true,
        allowanceSufficient,
        needsApproval: !allowanceSufficient,
        totalAmountUnits,
        recipients,
        amounts,
      };
    } catch (preflightErr: unknown) {
      const errObj = preflightErr as { shortMessage?: string; message?: string };
      const msg = errObj?.shortMessage || errObj?.message || "Arc Mainnet preflight check failed.";
      return emptyFail(`Preflight check failed: ${msg}`);
    }
  };

  const handleOpenPayoutModal = async () => {
    if (!activeBatch) return;
    setPayoutError(null);
    setPreflightStatus({ state: "checking", message: "Running Arc Mainnet safety preflight...", allowanceSufficient: false });
    setIsPayoutModalOpen(true);

    try {
      const check = await runMainnetPreflight(activeBatch);
      if (check.ok) {
        setPreflightStatus({
          state: "passed",
          message: check.needsApproval
            ? "Preflight passed (USDC approval + batch simulation verified on Arc Mainnet)."
            : "Preflight passed (balance, allowance & batch simulation verified on Arc Mainnet).",
          allowanceSufficient: check.allowanceSufficient,
        });
      } else {
        setPreflightStatus({
          state: "failed",
          message: check.error || "Preflight verification failed.",
          allowanceSufficient: false,
        });
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Preflight check failed";
      setPreflightStatus({
        state: "failed",
        message: msg,
        allowanceSufficient: false,
      });
    }
  };

  // Batch USDC Payout through ArcPayroll contract on Arc Mainnet (5042)
  const handleExecutePayout = async () => {
    const activeBatch = batches.find(b => b.id === activeBatchId);
    if (!activeBatch || !address || isActionPending) return;

    setError(null);
    setSuccess(null);
    setPayoutError(null);

    let preflight: Awaited<ReturnType<typeof runMainnetPreflight>>;
    try {
      preflight = await runMainnetPreflight(activeBatch);
    } catch (preflightErr: unknown) {
      const msg = preflightErr instanceof Error ? preflightErr.message : "Mainnet safety preflight failed.";
      setPayoutError(msg);
      setPreflightStatus({
        state: "failed",
        message: msg,
        allowanceSufficient: false,
      });
      return;
    }

    if (!preflight.ok) {
      setPayoutError(preflight.error || "Mainnet safety preflight failed.");
      setPreflightStatus({
        state: "failed",
        message: preflight.error || "Mainnet safety preflight failed.",
        allowanceSufficient: false,
      });
      return;
    }

    const payrollAddress = activePayrollAddress as Address;
    const readClient = publicClient ?? arcMainnetPublicClient;
    const { recipients, amounts, totalAmountUnits } = preflight;

    setIsExecuting(true);
    setCurrentExecutionIndex(-2); // -2 is Approval state

    const updatedContributors = activeBatch.contributors.map(c => ({
      ...c,
      status: "Pending" as "Awaiting" | "Pending" | "Paid" | "Failed"
    }));

    try {
      const timestamp = new Date().toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit"
      });

      // Step 1: Check and approve USDC allowance
      if (preflight.needsApproval) {
        const approveHash = await writeContractAsync({
          abi: ERC20_ABI,
          functionName: "approve",
          address: activeUsdcAddress,
          args: [payrollAddress, totalAmountUnits],
          chainId: activeChainId,
        });

        const approveReceipt = await readClient.waitForTransactionReceipt({ hash: approveHash });
        if (approveReceipt.status !== "success") {
          throw new Error("USDC approval transaction reverted on Arc Mainnet.");
        }

        const updatedAllowance = await readClient.readContract({
          address: activeUsdcAddress,
          abi: ERC20_ABI,
          functionName: "allowance",
          args: [address, payrollAddress],
        });
        if (updatedAllowance < totalAmountUnits) {
          throw new Error("USDC allowance after approval is still below required payroll total.");
        }
      }

      // Step 2: Simulate batchPayEmployees with confirmed allowance, then execute
      await readClient.simulateContract({
        account: address,
        address: payrollAddress,
        abi: PAYROLL_ABI,
        functionName: "batchPayEmployees",
        args: [recipients, amounts],
      });

      setCurrentExecutionIndex(-1); // -1 signifies broadcasting payouts

      const batchHash = await writeContractAsync({
        address: payrollAddress,
        abi: PAYROLL_ABI,
        functionName: "batchPayEmployees",
        args: [recipients, amounts],
        chainId: activeChainId,
      });

      const batchReceipt = await readClient.waitForTransactionReceipt({ hash: batchHash });
      if (batchReceipt.status !== "success") {
        throw new Error("Payroll batch transaction reverted on Arc Mainnet.");
      }

      // Success: Mark all as Paid on Arc Mainnet
      for (let i = 0; i < updatedContributors.length; i++) {
        updatedContributors[i].status = "Paid";
        updatedContributors[i].txHash = batchHash;
      }

      const finalBatchesList = batches.map(b =>
        b.id === activeBatch.id ? {
          ...b,
          status: "Paid" as const,
          executedAt: timestamp,
          chainId: activeChainId,
          network: activeChainConfig.name,
          contributors: updatedContributors
        } : b
      );

      saveBatches(finalBatchesList);
      setSuccess("Payroll batch executed successfully on Arc Mainnet! All payments transferred.");
      setIsPayoutModalOpen(false);

    } catch (error) {
      console.error("[DEBUG ERROR] Main catch block in handleExecutePayout. Complete Error Object:", error);
      const err = error as { name?: string; code?: number; message?: string; shortMessage?: string };
      const msg = err.shortMessage || err.message || "Transaction failed";

      const isUserRejection =
        err.name === "UserRejectedRequestError" ||
        err.code === 4001 ||
        /user rejected/i.test(err.message || "") ||
        /user rejected/i.test(err.shortMessage || "");

      const errorText = isUserRejection ? "User rejected signature request" : msg;

      for (let i = 0; i < updatedContributors.length; i++) {
        updatedContributors[i].status = "Failed";
        updatedContributors[i].errorMsg = errorText;
      }

      const finalBatchesList = batches.map(b =>
        b.id === activeBatch.id ? {
          ...b,
          status: "Approved" as const,
          contributors: updatedContributors
        } : b
      );

      saveBatches(finalBatchesList);
      setPayoutError(isUserRejection ? "Execution cancelled by user." : `Payroll execution failed: ${msg}`);
    } finally {
      setIsExecuting(false);
      setCurrentExecutionIndex(-1);
      refetchUsdc();
      if (refetchAllowance) {
        refetchAllowance();
      }
    }
  };

  const activeBatch = batches.find(b => b.id === activeBatchId) || null;
  const usdcBalanceFormatted = usdcBalance !== undefined
    ? Number(formatUnits(usdcBalance, 6))
    : 0;

  // Hydration state check
  if (!mounted) {
    return (
      <AppShell>
        <div className="space-y-6">
          <PageHeader
            eyebrow="Payroll"
            title="Payroll Runs"
            description="Syncing payroll configuration..."
          />
          <div className="grid gap-6 md:grid-cols-4">
            {[1, 2, 3, 4].map((i) => (
              <Card key={i} className="glass-card-component bg-[#060f24]/30 animate-pulse h-32" />
            ))}
          </div>
          <Card className="glass-card-component bg-[#060f24]/30 animate-pulse h-96" />
        </div>
      </AppShell>
    );
  }

  // Helper for active steps rendering mapping
  // Pipeline: Draft -> Approved -> Wallet Signed -> Completed
  const getPipelineSteps = (batch: PayrollBatch) => {
    const status = batch.status;
    const steps = [
      {
        label: "Draft",
        description: "Roster snap locked",
        time: batch.createdAt,
        isCompleted: status !== "Draft" && status !== "Pending",
        isActive: status === "Draft" || status === "Pending",
        icon: FileText
      },
      {
        label: "Approved",
        description: "Audit completed",
        time: batch.approvedAt,
        isCompleted: status === "Paid" || status === "Partially Paid",
        isActive: status === "Approved",
        icon: ShieldCheck
      },
      {
        label: "Wallet Signed",
        description: "Allowances & signatures",
        time: isExecuting ? "Signing..." : batch.executedAt ? "Signed" : undefined,
        isCompleted: status === "Paid" || status === "Partially Paid",
        isActive: isExecuting,
        icon: Key
      },
      {
        label: "Completed",
        description: "On-chain execution",
        time: batch.executedAt,
        isCompleted: status === "Paid" || status === "Partially Paid",
        isActive: (status === "Paid" || status === "Partially Paid") && !isExecuting,
        icon: CheckCircle2
      }
    ];
    return steps;
  };

  return (
    <AppShell>
      <div className="relative space-y-6">
        {/* Ambient background glows */}
        <div className="orb orb-1 opacity-40" />
        <div className="orb orb-3 opacity-30" />

        <div className="relative z-10 flex flex-col justify-between sm:flex-row sm:items-center gap-4">
          <PageHeader
            eyebrow="Payroll Manager"
            title="Premium Payroll Runs"
            description="Generate weekly and monthly payroll rosters, verify smart contract alignment, and execute stablecoin payouts."
          />

          {/* Active Execution Network: Arc Mainnet (5042) */}
          <div className="flex items-center gap-2 px-4 py-2 bg-[#070e1c]/90 rounded-2xl border border-emerald-500/25 backdrop-blur-md shrink-0 shadow-lg">
            <Image src="/chains/arc.png" alt="Arc Mainnet" width={18} height={18} className="rounded-full" />
            <span className="text-xs font-semibold text-white">Arc Mainnet</span>
            <Badge
              variant="outline"
              className="text-[10px] font-mono border-emerald-500/30 bg-emerald-500/10 text-emerald-300 px-1.5 py-0"
            >
              5042
            </Badge>
            <span
              className={cn(
                "w-1.5 h-1.5 rounded-full",
                isWalletOnSelectedChain ? "bg-emerald-400 animate-pulse" : "bg-amber-400"
              )}
            />
          </div>
        </div>

        {storageError && (
          <div className="relative z-10 flex gap-3 p-4 rounded-xl border border-amber-500/20 bg-amber-500/10 text-amber-200 text-sm">
            <AlertTriangle className="h-5 w-5 shrink-0 text-amber-400 mt-0.5" />
            <div>
              <p className="font-semibold">Local Storage Corrupted</p>
              <p className="mt-1 text-xs text-amber-300/90 leading-relaxed">
                Workspace payroll configuration history is corrupted. Falling back to safe calculation arrays.
              </p>
            </div>
          </div>
        )}

        {/* ── 1. Payroll Overview Cards (Top) ─────────────────────── */}
        <div className="relative z-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {/* Card 1: Total USDC Paid */}
          <Card className="glass-card-component relative overflow-hidden group transition-all duration-250 ease-out hover:translate-y-[-4px] hover:shadow-[0_20px_40px_-5px_rgba(16,185,129,0.22)] border-white/8 hover:border-emerald-500/50">
            {/* Top glass highlights & shimmers */}
            <div className="absolute top-0 left-0 right-0 h-[1px] bg-gradient-to-r from-transparent via-white/25 to-transparent pointer-events-none" />
            <div className="absolute inset-0 bg-gradient-to-b from-white/[0.09] to-transparent h-1/2 pointer-events-none" />
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_30%,rgba(255,255,255,0.07),transparent_50%)] pointer-events-none" />
            <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/[0.08] to-transparent translate-x-[-100%] group-hover:translate-x-[100%] transition-transform duration-1000 ease-out pointer-events-none" />

            {/* Pulsing card background glow */}
            <div className="absolute -top-10 -right-10 w-28 h-28 rounded-full bg-emerald-500/15 blur-3xl group-hover:bg-emerald-500/22 transition-all duration-500 animate-[pulse_3s_infinite]" />

            <CardHeader className="flex flex-row items-center justify-between pb-2 space-y-0 relative z-10">
              <CardTitle className="text-xs font-bold text-slate-200 uppercase tracking-wider">
                Total USDC Paid
              </CardTitle>
              {/* Glowing Icon Container */}
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500/35 to-emerald-500/5 border border-emerald-500/35 shadow-[0_0_18px_rgba(16,185,129,0.35)] group-hover:shadow-[0_0_28px_rgba(16,185,129,0.6)] group-hover:scale-105 transition-all duration-300">
                <Coins className="h-6 w-6 text-emerald-400 group-hover:scale-110 transition-transform duration-300" />
              </div>
            </CardHeader>
            <CardContent className="relative z-10">
              <p className="text-4xl font-black tracking-tight text-white mt-1">
                {stats.totalUsdcPaid.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </p>
              <p className="text-[10px] text-slate-400 mt-1.5 font-medium">
                Aggregated successful payouts
              </p>
            </CardContent>
          </Card>

          {/* Card 2: Contributors Paid */}
          <Card className="glass-card-component relative overflow-hidden group transition-all duration-250 ease-out hover:translate-y-[-4px] hover:shadow-[0_20px_40px_-5px_rgba(59,130,246,0.22)] border-white/8 hover:border-blue-500/50">
            {/* Top glass highlights & shimmers */}
            <div className="absolute top-0 left-0 right-0 h-[1px] bg-gradient-to-r from-transparent via-white/25 to-transparent pointer-events-none" />
            <div className="absolute inset-0 bg-gradient-to-b from-white/[0.09] to-transparent h-1/2 pointer-events-none" />
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_30%,rgba(255,255,255,0.07),transparent_50%)] pointer-events-none" />
            <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/[0.08] to-transparent translate-x-[-100%] group-hover:translate-x-[100%] transition-transform duration-1000 ease-out pointer-events-none" />

            {/* Pulsing card background glow */}
            <div className="absolute -top-10 -right-10 w-28 h-28 rounded-full bg-blue-500/15 blur-3xl group-hover:bg-blue-500/22 transition-all duration-500 animate-[pulse_3s_infinite]" />

            <CardHeader className="flex flex-row items-center justify-between pb-2 space-y-0 relative z-10">
              <CardTitle className="text-xs font-bold text-slate-200 uppercase tracking-wider">
                Contributors Paid
              </CardTitle>
              {/* Glowing Icon Container */}
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-blue-500/35 to-blue-500/5 border border-blue-500/35 shadow-[0_0_18px_rgba(59,130,246,0.35)] group-hover:shadow-[0_0_28px_rgba(59,130,246,0.6)] group-hover:scale-105 transition-all duration-300">
                <UsersRound className="h-6 w-6 text-blue-400 group-hover:scale-110 transition-transform duration-300" />
              </div>
            </CardHeader>
            <CardContent className="relative z-10">
              <p className="text-4xl font-black tracking-tight text-white mt-1">
                {stats.contributorsPaidCount}
              </p>
              <p className="text-[10px] text-slate-400 mt-1.5 font-medium">
                Unique receiving addresses
              </p>
            </CardContent>
          </Card>

          {/* Card 3: Payroll Runs */}
          <Card className="glass-card-component relative overflow-hidden group transition-all duration-250 ease-out hover:translate-y-[-4px] hover:shadow-[0_20px_40px_-5px_rgba(168,85,247,0.22)] border-white/8 hover:border-purple-500/50">
            {/* Top glass highlights & shimmers */}
            <div className="absolute top-0 left-0 right-0 h-[1px] bg-gradient-to-r from-transparent via-white/25 to-transparent pointer-events-none" />
            <div className="absolute inset-0 bg-gradient-to-b from-white/[0.09] to-transparent h-1/2 pointer-events-none" />
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_30%,rgba(255,255,255,0.07),transparent_50%)] pointer-events-none" />
            <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/[0.08] to-transparent translate-x-[-100%] group-hover:translate-x-[100%] transition-transform duration-1000 ease-out pointer-events-none" />

            {/* Pulsing card background glow */}
            <div className="absolute -top-10 -right-10 w-28 h-28 rounded-full bg-purple-500/15 blur-3xl group-hover:bg-purple-500/22 transition-all duration-500 animate-[pulse_3s_infinite]" />

            <CardHeader className="flex flex-row items-center justify-between pb-2 space-y-0 relative z-10">
              <CardTitle className="text-xs font-bold text-slate-200 uppercase tracking-wider">
                Payroll Runs
              </CardTitle>
              {/* Glowing Icon Container */}
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-purple-500/35 to-purple-500/5 border border-purple-500/35 shadow-[0_0_18px_rgba(168,85,247,0.35)] group-hover:shadow-[0_0_28px_rgba(168,85,247,0.6)] group-hover:scale-105 transition-all duration-300">
                <FileSpreadsheet className="h-6 w-6 text-purple-400 group-hover:scale-110 transition-transform duration-300" />
              </div>
            </CardHeader>
            <CardContent className="relative z-10">
              <p className="text-4xl font-black tracking-tight text-white mt-1">
                {stats.payrollRunsCount}
              </p>
              <p className="text-[10px] text-slate-400 mt-1.5 font-medium">
                Batches successfully executed
              </p>
            </CardContent>
          </Card>

          {/* Card 4: Success Rate */}
          <Card className="glass-card-component relative overflow-hidden group transition-all duration-250 ease-out hover:translate-y-[-4px] hover:shadow-[0_20px_40px_-5px_rgba(6,182,212,0.22)] border-white/8 hover:border-cyan-500/50">
            {/* Top glass highlights & shimmers */}
            <div className="absolute top-0 left-0 right-0 h-[1px] bg-gradient-to-r from-transparent via-white/25 to-transparent pointer-events-none" />
            <div className="absolute inset-0 bg-gradient-to-b from-white/[0.09] to-transparent h-1/2 pointer-events-none" />
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_30%,rgba(255,255,255,0.07),transparent_50%)] pointer-events-none" />
            <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/[0.08] to-transparent translate-x-[-100%] group-hover:translate-x-[100%] transition-transform duration-1000 ease-out pointer-events-none" />

            {/* Pulsing card background glow */}
            <div className="absolute -top-10 -right-10 w-28 h-28 rounded-full bg-cyan-500/15 blur-3xl group-hover:bg-cyan-500/22 transition-all duration-500 animate-[pulse_3s_infinite]" />

            <CardHeader className="flex flex-row items-center justify-between pb-2 space-y-0 relative z-10">
              <CardTitle className="text-xs font-bold text-slate-200 uppercase tracking-wider">
                Success Rate
              </CardTitle>
              {/* Glowing Icon Container */}
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-500/35 to-cyan-500/5 border border-cyan-500/35 shadow-[0_0_18px_rgba(6,182,212,0.35)] group-hover:shadow-[0_0_28px_rgba(6,182,212,0.6)] group-hover:scale-105 transition-all duration-300">
                <TrendingUp className="h-6 w-6 text-cyan-400 group-hover:scale-110 transition-transform duration-300" />
              </div>
            </CardHeader>
            <CardContent className="relative z-10">
              <p className="text-4xl font-black tracking-tight text-white mt-1">
                {stats.successRate.toFixed(1)}%
              </p>
              <p className="text-[10px] text-slate-400 mt-1.5 font-medium">
                Broadcasting success ratio
              </p>
            </CardContent>
          </Card>
        </div>

        {!isConnected ? (
          <Card className="relative z-10 glass-card-component">
            <CardContent className="py-16 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#6d5dfc]/10 border border-[#6d5dfc]/15 text-[#4f8cff] mx-auto mb-4 animate-pulse">
                <Lock className="h-6 w-6" />
              </div>
              <h3 className="text-lg font-bold text-white mb-2">Payroll Access Locked</h3>
              <p className="text-xs text-slate-400 mt-1 mb-6 max-w-sm mx-auto leading-relaxed">
                Connect your wallet in the header navigation to generate payroll batches and manage contributor payouts.
              </p>
              <div className="flex justify-center">
                <ConnectWalletButton />
              </div>
            </CardContent>
          </Card>
        ) : (
          <>
            {/* Form Messages */}
            {(error || success) && (
              <div className="relative z-10 space-y-2">
                {error && (
                  <div className="text-xs text-rose-400 bg-rose-500/10 border border-rose-500/20 rounded-xl p-4 flex gap-3">
                    <AlertCircle className="h-5 w-5 shrink-0 text-rose-400" />
                    <span>{error}</span>
                  </div>
                )}
                {success && (
                  <div className="text-xs text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 rounded-xl p-4 flex gap-3">
                    <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-400" />
                    <span>{success}</span>
                  </div>
                )}
              </div>
            )}

            {/* ── Main Grid ────────────────────────────────────────── */}
            <div className="relative z-10 grid gap-6 xl:grid-cols-[1.1fr_0.9fr]">

              {/* Left Column: Generator, Contract widget, Quick Actions, Live Activity */}
              <div className="space-y-6">

                {/* ── 2. Unified Payroll Generator Card ───────────────── */}
                <Card className="glass-card-component overflow-hidden">
                  <div className="border-b border-white/5 bg-white/[0.02]">
                    <div className="flex items-center justify-between px-5 pt-4 pb-2">
                      <div>
                        <CardTitle className="text-base font-semibold text-white">Generate Payroll Roster</CardTitle>
                        <CardDescription className="text-xs text-slate-400 mt-0.5">
                          Create draft execution lists based on active cycles
                        </CardDescription>
                      </div>
                    </div>
                    {/* Unified Tabs */}
                    <div className="flex border-t border-white/5 mt-2">
                      <button
                        onClick={() => setActiveGeneratorTab("monthly")}
                        disabled={isActionPending}
                        className={cn(
                          "flex-1 py-3 text-xs font-semibold uppercase tracking-wider text-center transition-all border-b-2 focus:outline-none focus:ring-1 focus:ring-[#6d5dfc]/30",
                          activeGeneratorTab === "monthly"
                            ? "text-[#4f8cff] border-[#4f8cff] bg-white/[0.01]"
                            : "text-slate-400 border-transparent hover:text-white hover:bg-white/[0.01]"
                        )}
                      >
                        Monthly Payroll
                      </button>
                      <button
                        onClick={() => setActiveGeneratorTab("weekly")}
                        disabled={isActionPending}
                        className={cn(
                          "flex-1 py-3 text-xs font-semibold uppercase tracking-wider text-center transition-all border-b-2 focus:outline-none focus:ring-1 focus:ring-[#6d5dfc]/30",
                          activeGeneratorTab === "weekly"
                            ? "text-[#4f8cff] border-[#4f8cff] bg-white/[0.01]"
                            : "text-slate-400 border-transparent hover:text-white hover:bg-white/[0.01]"
                        )}
                      >
                        Weekly Payroll
                      </button>
                    </div>
                  </div>

                  <CardContent className="p-6">
                    {activeGeneratorTab === "monthly" ? (
                      <form onSubmit={handleGenerateMonthlyBatch} className="space-y-4">
                        <div className="space-y-1.5">
                          <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
                            Select Payroll Month
                          </label>
                          <select
                            value={selectedMonth}
                            onChange={(e) => setSelectedMonth(e.target.value)}
                            disabled={isActionPending}
                            className="w-full rounded-xl bg-[#060f24] border border-white/8 px-4 py-2.5 text-sm text-white focus:outline-none focus:border-[#4f8cff] focus:ring-1 focus:ring-[#4f8cff] transition-all cursor-pointer disabled:opacity-50"
                          >
                            {MONTH_OPTIONS.map((m) => (
                              <option key={m} value={m} className="bg-[#060f24] text-white">
                                {m}
                              </option>
                            ))}
                          </select>
                        </div>
                        <p className="text-xs text-slate-400 leading-relaxed">
                          Compiles active monthly contributors due for payments (e.g. 1st or 15th of month schedules).
                        </p>
                        <div className="flex justify-center w-full pt-2">
                          <Button
                            type="submit"
                            disabled={isActionPending}
                            className="w-full md:max-w-[360px] relative overflow-hidden bg-gradient-to-r from-[#6d5dfc] via-[#5c4df0] to-[#00c2ff] text-white font-semibold py-2.5 rounded-xl transition-all duration-300 shadow-[0_0_15px_rgba(109,93,252,0.3)] hover:shadow-[0_0_25px_rgba(109,93,252,0.5)] hover:-translate-y-0.5 hover:scale-[1.01] active:translate-y-0 active:scale-100 group whitespace-nowrap gap-2 border-0"
                          >
                            <span className="absolute inset-0 w-full h-full bg-gradient-to-r from-transparent via-white/10 to-transparent -translate-x-full group-hover:animate-[shimmer-slide_0.8s_ease-out_forwards] skew-x-12" />
                            {isActionPending ? (
                              <>
                                <Loader2 className="h-4.5 w-4.5 animate-spin" />
                                Operation pending...
                              </>
                            ) : (
                              <>
                                <Plus className="h-4.5 w-4.5" />
                                Generate Monthly Batch
                              </>
                            )}
                          </Button>
                        </div>
                      </form>
                    ) : (
                      <form onSubmit={handleGenerateWeeklyBatch} className="space-y-4">
                        <div className="space-y-1.5">
                          <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
                            Select Weekly Period
                          </label>
                          <select
                            value={selectedWeeklyPeriodIndex}
                            onChange={(e) => setSelectedWeeklyPeriodIndex(parseInt(e.target.value))}
                            disabled={isActionPending}
                            className="w-full rounded-xl bg-[#060f24] border border-white/8 px-4 py-2.5 text-sm text-white focus:outline-none focus:border-[#4f8cff] focus:ring-1 focus:ring-[#4f8cff] transition-all cursor-pointer disabled:opacity-50"
                          >
                            {weeklyPeriods.map((period, index) => (
                              <option key={index} value={index} className="bg-[#060f24] text-white">
                                {period.label}
                              </option>
                            ))}
                          </select>
                        </div>
                        <p className="text-xs text-slate-400 leading-relaxed">
                          Compiles active weekly contributors due for payments (e.g. weekly Friday schedules) in the selected period.
                        </p>
                        <div className="flex justify-center w-full pt-2">
                          <Button
                            type="submit"
                            disabled={isActionPending}
                            className="w-full md:max-w-[360px] relative overflow-hidden bg-gradient-to-r from-[#6d5dfc] via-[#5c4df0] to-[#00c2ff] text-white font-semibold py-2.5 rounded-xl transition-all duration-300 shadow-[0_0_15px_rgba(109,93,252,0.3)] hover:shadow-[0_0_25px_rgba(109,93,252,0.5)] hover:-translate-y-0.5 hover:scale-[1.01] active:translate-y-0 active:scale-100 group whitespace-nowrap gap-2 border-0"
                          >
                            <span className="absolute inset-0 w-full h-full bg-gradient-to-r from-transparent via-white/10 to-transparent -translate-x-full group-hover:animate-[shimmer-slide_0.8s_ease-out_forwards] skew-x-12" />
                            {isActionPending ? (
                              <>
                                <Loader2 className="h-4.5 w-4.5 animate-spin" />
                                Operation pending...
                              </>
                            ) : (
                              <>
                                <Plus className="h-4.5 w-4.5" />
                                Generate Weekly Batch
                              </>
                            )}
                          </Button>
                        </div>
                      </form>
                    )}
                  </CardContent>
                </Card>

                {/* ── 10. Smart Contract Status Widget ────────────────── */}
                <Card className="glass-card-component">
                  <CardHeader className="pb-3 flex flex-row items-center justify-between space-y-0">
                    <div>
                      <CardTitle className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                        Smart Contract Status
                      </CardTitle>
                      <CardDescription className="text-[10px] text-slate-500 mt-0.5">
                        Arc Mainnet deployment &amp; USDC configuration
                      </CardDescription>
                    </div>
                    <Badge
                      variant={
                        isWalletOnSelectedChain ? "success" : isConnected ? "warning" : "outline"
                      }
                      className={cn(
                        "text-[10px]",
                        !isWalletOnSelectedChain && isConnected && "border-amber-500/40 text-amber-400 bg-amber-500/10"
                      )}
                    >
                      {isWalletOnSelectedChain ? "Connected" : isConnected ? "Wrong Network" : "Disconnected"}
                    </Badge>
                  </CardHeader>
                  <CardContent className="text-xs space-y-2">
                    <div className="flex justify-between py-1 border-b border-white/5">
                      <span className="text-slate-400">Target Contract</span>
                      <span className="font-semibold text-white">
                        {activeChainConfig.contractName}
                      </span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-white/5">
                      <span className="text-slate-400">Chain Target</span>
                      <span className="font-semibold text-white">
                        {activeChainConfig.name} ({activeChainId})
                      </span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-white/5">
                      <span className="text-slate-400">USDC Token</span>
                      <span className="font-mono text-[10px] text-slate-300">
                        {shortenAddress(activeUsdcAddress)}
                      </span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-white/5">
                      <span className="text-slate-400">Status</span>
                      <span
                        className={cn(
                          "font-semibold",
                          contractVerification.status === "verified"
                            ? "text-emerald-400"
                            : contractVerification.status === "checking"
                            ? "text-blue-400"
                            : "text-amber-400"
                        )}
                      >
                        {contractVerification.message}
                      </span>
                    </div>
                    <div className="pt-2">
                      <span className="text-slate-500 text-[10px] uppercase font-bold block mb-1">Contract Address</span>
                      {isContractConfigured ? (
                        <div className="flex items-center justify-between gap-2 bg-white/5 border border-white/8 rounded-lg p-2 font-mono text-[10px] text-slate-300">
                          <span className="truncate">{activePayrollAddress}</span>
                          <div className="flex shrink-0 items-center gap-1.5">
                            <button
                              onClick={() => handleCopy("contract-addr", activePayrollAddress)}
                              className="p-1 hover:bg-white/10 rounded text-slate-400 hover:text-white transition-colors"
                              title="Copy Address"
                            >
                              {copiedId === "contract-addr" ? (
                                <Check className="h-3.5 w-3.5 text-emerald-400" />
                              ) : (
                                <Copy className="h-3.5 w-3.5" />
                              )}
                            </button>
                            <a
                              href={`${activeChainConfig.explorerUrl}/address/${activePayrollAddress}`}
                              target="_blank"
                              rel="noreferrer"
                              className="p-1 hover:bg-white/10 rounded text-slate-400 hover:text-white transition-colors"
                              title="View on Arc Explorer"
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                            </a>
                          </div>
                        </div>
                      ) : (
                        <div className="bg-amber-500/10 border border-amber-500/20 rounded-lg p-2 text-[10px] text-amber-300">
                          Not deployed yet — set <span className="font-mono">NEXT_PUBLIC_ARC_MAINNET_PAYROLL_ADDRESS</span> after deploying ArcPayroll.
                        </div>
                      )}
                    </div>
                  </CardContent>
                </Card>

                {/* ── 8. Quick Actions Panel ──────────────────────────── */}
                <Card className="glass-card-component">
                  <CardHeader className="pb-3">
                    <CardTitle className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                      Quick Operations
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="grid grid-cols-2 gap-3">
                    <Link
                      href="/contributors"
                      className="flex items-center gap-2 p-3 rounded-xl border border-white/5 bg-white/[0.01] hover:bg-white/5 hover:border-white/10 text-xs font-medium text-slate-300 hover:text-white transition-all group"
                    >
                      <Plus className="h-4 w-4 text-[#6d5dfc] group-hover:scale-110 transition-transform" />
                      Add Contributor
                    </Link>
                    <button
                      onClick={() => setActiveGeneratorTab(activeGeneratorTab === "monthly" ? "weekly" : "monthly")}
                      className="flex items-center gap-2 p-3 rounded-xl border border-white/5 bg-white/[0.01] hover:bg-white/5 hover:border-white/10 text-xs font-medium text-slate-300 hover:text-white transition-all group text-left"
                    >
                      <Plus className="h-4 w-4 text-cyan-400 group-hover:scale-110 transition-transform" />
                      Generate Payroll
                    </button>
                  </CardContent>
                </Card>

                {/* ── 7. Live Activity Widget ─────────────────────────── */}
                <Card className="glass-card-component">
                  <CardHeader className="pb-3">
                    <CardTitle className="text-xs font-semibold text-slate-400 uppercase tracking-wider flex items-center gap-2">
                      <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
                      Live Payout activity
                    </CardTitle>
                    <CardDescription className="text-[10px] text-slate-500">
                      Real-time stream of successful payroll transfers
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="pt-1">
                    {liveActivities.length === 0 ? (
                      <div className="flex flex-col items-center justify-center py-6 text-center border border-dashed border-white/5 rounded-xl bg-white/[0.01] p-4">
                        <Coins className="h-6 w-6 text-slate-600 mb-1" />
                        <p className="text-[11px] text-slate-500">No payroll history yet.</p>
                        <p className="text-[9px] text-slate-600 mt-0.5">Generate your first payroll run to see payout activity.</p>
                      </div>
                    ) : (
                      <div className="space-y-3.5">
                        {liveActivities.map((act) => (
                          <div key={act.id} className="flex items-center justify-between text-xs border-b border-white/5 pb-2.5 last:border-0 last:pb-0">
                            <div>
                              <div className="flex items-center gap-1.5">
                                <p className="font-semibold text-white">{act.contributorName}</p>
                                {act.isTestnet && (
                                  <span className="text-[9px] px-1.5 py-0 rounded bg-slate-500/20 text-slate-400 border border-white/10">
                                    Testnet
                                  </span>
                                )}
                              </div>
                              <p className="text-[10px] text-slate-500 mt-0.5">{act.role} · {act.date}</p>
                            </div>
                            <div className="text-right">
                              <span className="font-semibold text-[#4f8cff]">{act.amount.toLocaleString()} USDC</span>
                              {act.txHash && (
                                <a
                                  href={getExplorerTxUrl(act.txHash, act.chainId)}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="text-[9px] text-slate-500 hover:text-white flex items-center gap-0.5 justify-end mt-0.5"
                                >
                                  Mined
                                  <ExternalLink className="h-2.5 w-2.5" />
                                </a>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </CardContent>
                </Card>

              </div>

              {/* Right Column: Active Batch pipeline details & History */}
              <div className="space-y-6">

                {/* Active Batch Container */}
                {!activeBatch ? (
                  <Card className="glass-card-component flex flex-col items-center justify-center text-center p-12 min-h-[400px]">
                    <div className="h-14 w-14 rounded-2xl bg-white/5 border border-white/8 flex items-center justify-center text-slate-500 mb-4">
                      <CalendarDays className="h-6 w-6" />
                    </div>
                    <h3 className="text-sm font-semibold text-slate-300">No active run selected</h3>
                    <p className="text-xs text-slate-500 mt-2 max-w-sm leading-relaxed">
                      Select a run from the history or generate a new month run to inspect recipient breakdowns, audit totals, and initiate payments.
                    </p>
                  </Card>
                ) : (
                  <div className="space-y-6">

                    {/* Active Run Header */}
                    <div className="glow-border-shell">
                      <div className="border-0 bg-[#060f24]/90 rounded-2xl p-5 space-y-5">

                        <div>
                          <div className="flex flex-wrap items-center gap-2 mb-2">
                            <Badge variant="blue">
                              {activeBatch.type || "Monthly"} Run
                            </Badge>
                            <Badge
                              variant="outline"
                              className={cn(
                                "text-[10px]",
                                isLegacyTestnetBatch(activeBatch)
                                  ? "border-amber-500/30 bg-amber-500/10 text-amber-300"
                                  : "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                              )}
                            >
                              {getPayrollBatchNetworkLabel(activeBatch)}
                            </Badge>
                          </div>
                          <h3 className="text-lg font-bold text-white leading-tight">{activeBatch.month}</h3>
                          <p className="text-xs text-slate-400 mt-1">
                            {activeBatch.recipientsCount} Contributors · {activeBatch.totalAmount.toLocaleString()} USDC
                          </p>
                        </div>

                        {/* ── 3. Payroll Pipeline Progress Tracker ────────────── */}
                        <div className="border-t border-b border-white/5 py-4">
                          <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-3">
                            Pipeline Progress
                          </p>
                          <div className="grid grid-cols-4 gap-2 relative">
                            {/* Line connector */}
                            <div className="absolute top-4 left-[12.5%] right-[12.5%] h-0.5 bg-white/5 z-0" />

                            {getPipelineSteps(activeBatch).map((step, idx) => {
                              const StepIcon = step.icon;
                              const isCompleted = step.isCompleted;
                              const isActive = step.isActive;

                              return (
                                <div key={idx} className="flex flex-col items-center text-center relative z-10 group">
                                  <div
                                    className={cn(
                                      "h-8.5 w-8.5 rounded-full border flex items-center justify-center transition-all duration-300",
                                      isCompleted
                                        ? "bg-emerald-500/10 border-emerald-500/40 text-emerald-400 shadow-[0_0_10px_rgba(16,185,129,0.25)]"
                                        : isActive
                                        ? "bg-[#6d5dfc]/10 border-[#6d5dfc]/50 text-[#4f8cff] shadow-[0_0_12px_rgba(109,93,252,0.4)] animate-pulse"
                                        : "bg-[#060f24] border-white/8 text-slate-500"
                                    )}
                                  >
                                    <StepIcon className="h-4 w-4" />
                                  </div>
                                  <span className={cn(
                                    "text-[10px] font-bold mt-2",
                                    isActive ? "text-[#4f8cff]" : isCompleted ? "text-slate-300" : "text-slate-500"
                                  )}>
                                    {step.label}
                                  </span>
                                  {step.time && (
                                    <span className="text-[8px] text-slate-500 font-mono mt-0.5 block truncate max-w-full">
                                      {step.time.split(",")[0]}
                                    </span>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </div>

                        {/* Pipeline Actions */}
                        <div>
                          {activeBatch.status === "Draft" && (
                            <div className="space-y-3">
                              <p className="text-xs text-slate-400 leading-relaxed">
                                Verify roster details below. Submit for review once alignment is audited.
                              </p>
                              <Button
                                onClick={() => handleAdvanceStatus(activeBatch.id, "Pending")}
                                disabled={isActionPending}
                                className="w-full btn-electric gap-2"
                              >
                                <Play className="h-4 w-4" />
                                Submit Roster for Review
                              </Button>
                            </div>
                          )}

                          {activeBatch.status === "Pending" && (
                            <div className="space-y-3">
                              <p className="text-xs text-slate-400 leading-relaxed">
                                Pending workspace administrator audit. Verify keys and salaries below.
                              </p>
                              <Button
                                onClick={() => handleAdvanceStatus(activeBatch.id, "Approved")}
                                disabled={isActionPending}
                                className="w-full btn-electric gap-2"
                              >
                                <ShieldCheck className="h-4 w-4" />
                                Approve Payroll Run
                              </Button>
                            </div>
                          )}

                          {activeBatch.status === "Approved" && (
                            <div className="space-y-3">
                              <p className="text-xs text-slate-400 leading-relaxed">
                                Batch authorized. Launch the execution pipeline to pay contributors.
                              </p>

                              {!isConnected ? (
                                <Button
                                  disabled
                                  className="w-full btn-electric gap-2 opacity-60"
                                >
                                  <Lock className="h-4 w-4" />
                                  Connect Wallet to Execute
                                </Button>
                              ) : isLegacyTestnetBatch(activeBatch) ? (
                                <div className="rounded-xl border border-amber-500/20 bg-amber-500/10 p-3 text-xs text-amber-300 leading-relaxed">
                                  This batch was created on {getPayrollBatchNetworkLabel(activeBatch)}. Historical Testnet batches cannot be executed on Arc Mainnet — generate a new Arc Mainnet batch to pay contributors.
                                </div>
                              ) : !isWalletOnSelectedChain ? (
                                <div className="space-y-2">
                                  <p className="text-xs text-amber-300/90 leading-relaxed">
                                    Payroll executes exclusively on Arc Mainnet (5042). Switch your wallet to Arc Mainnet to review and sign payouts.
                                  </p>
                                  <Button
                                    onClick={handleSwitchToArcMainnet}
                                    disabled={isActionPending}
                                    className="w-full btn-electric gap-2"
                                  >
                                    <Send className="h-4 w-4" />
                                    {isSwitching || isNetworkSettingUp ? "Switching..." : `Switch Network to ${activeChainConfig.name}`}
                                  </Button>
                                </div>
                              ) : (
                                <Button
                                  onClick={handleOpenPayoutModal}
                                  disabled={isActionPending}
                                  className="w-full btn-electric gap-2"
                                >
                                  <Send className="h-4 w-4" />
                                  Confirm & Execute Payouts
                                </Button>
                              )}
                            </div>
                          )}

                          {/* ── 4. Premium Payroll Execution Summary ──────────── */}
                          {(activeBatch.status === "Paid" || activeBatch.status === "Partially Paid") && (
                            <div className={cn(
                              "border rounded-xl p-4 space-y-3 text-xs backdrop-blur-md",
                              activeBatch.status === "Paid"
                                ? "bg-emerald-500/5 border-emerald-500/15 text-emerald-400"
                                : "bg-amber-500/5 border-amber-500/15 text-amber-200"
                            )}>
                              <div className="flex items-center gap-2 font-bold text-sm">
                                <ShieldCheck className={cn("h-5 w-5 shrink-0", activeBatch.status === "Paid" ? "text-emerald-400" : "text-amber-400")} />
                                <span>
                                  {activeBatch.status === "Paid" ? "Payroll Completed Successfully" : "Payroll Completed with Failures"}
                                </span>
                              </div>
                              <div className="grid grid-cols-2 gap-3 text-slate-300 py-1 border-t border-b border-white/5 my-1">
                                <div>
                                  <span className="text-[10px] text-slate-500 uppercase block font-semibold">Employees Paid</span>
                                  <span className="font-semibold text-white">
                                    {activeBatch.contributors.filter(c => c.status === "Paid").length} contributors
                                  </span>
                                </div>
                                <div>
                                  <span className="text-[10px] text-slate-500 uppercase block font-semibold">USDC Disbursed</span>
                                  <span className="font-semibold text-white">
                                    {activeBatch.contributors.filter(c => c.status === "Paid").reduce((s, c) => s + c.salaryAmount, 0).toLocaleString()} USDC
                                  </span>
                                </div>
                                <div className="col-span-2">
                                  <span className="text-[10px] text-slate-500 uppercase block font-semibold">Execution Date</span>
                                  <span className="font-semibold text-white">{activeBatch.executedAt}</span>
                                </div>
                              </div>

                              {/* Grab transaction hash from the first paid contributor */}
                              {activeBatch.contributors.find(c => c.status === "Paid" && c.txHash) && (
                                <div className="space-y-1.5 pt-1">
                                  <span className="text-[10px] text-slate-500 uppercase block font-semibold">Transaction Link</span>
                                  <a
                                    href={getExplorerTxUrl(activeBatch.contributors.find(c => c.status === "Paid")?.txHash, activeBatch.chainId)}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="inline-flex items-center gap-1 text-[#4f8cff] hover:underline font-mono text-[10px] break-all bg-white/5 p-2 border border-white/8 rounded-lg w-full justify-between"
                                  >
                                    <span className="truncate mr-2">
                                      {activeBatch.contributors.find(c => c.status === "Paid")?.txHash}
                                    </span>
                                    <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                                  </a>
                                </div>
                              )}
                            </div>
                          )}

                        </div>

                      </div>
                    </div>

                    {/* ── 6. Contributor Breakdown Roster ─────────────────── */}
                    <Card className="glass-card-component">
                      <CardHeader className="pb-3">
                        <CardTitle className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                          Contributor Breakdown
                        </CardTitle>
                        <CardDescription className="text-[10px] text-slate-500">
                          Roster config snapshots for {activeBatch.month}
                        </CardDescription>
                      </CardHeader>
                      <CardContent className="pt-1">
                        <div className="overflow-x-auto">
                          <div className="min-w-[500px] space-y-2.5">
                            {/* Headers */}
                            <div className="grid grid-cols-[1.5fr_1.5fr_1fr_1fr] bg-white/5 px-4 py-2 text-[10px] font-semibold text-slate-400 rounded-lg">
                              <span>CONTRIBUTOR / ROLE</span>
                              <span>WALLET</span>
                              <span>STATUS</span>
                              <span className="text-right">SALARY</span>
                            </div>

                            {/* Rows */}
                            {activeBatch.contributors.map(c => (
                              <div
                                key={c.id}
                                className="grid grid-cols-[1.5fr_1.5fr_1fr_1fr] items-center border border-white/5 px-4 py-3 text-xs text-slate-300 rounded-xl hover:bg-white/[0.01] hover:border-white/10 transition-all"
                              >
                                {/* Contributor with initials avatar */}
                                <div className="flex items-center gap-2.5 min-w-0 pr-2">
                                  <div className="h-7 w-7 rounded-full bg-gradient-to-br from-[#4f8cff] to-[#6d5dfc] text-white flex items-center justify-center text-[10px] font-bold shrink-0 shadow-[0_0_10px_rgba(109,93,252,0.2)]">
                                    {getInitials(c.fullName)}
                                  </div>
                                  <div className="truncate">
                                    <p className="font-semibold text-white truncate">{c.fullName}</p>
                                    <p className="text-[9px] text-slate-500 truncate mt-0.5">{c.role}</p>
                                  </div>
                                </div>

                                {/* Wallet */}
                                <div className="flex items-center gap-1.5 font-mono text-slate-400 pr-1.5">
                                  <span>{shortenAddress(c.walletAddress)}</span>
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    className="h-6 w-6 p-0 hover:bg-white/10"
                                    onClick={() => handleCopy(c.id, c.walletAddress)}
                                    title="Copy address"
                                  >
                                    {copiedId === c.id ? (
                                      <Check className="h-3 w-3 text-emerald-400" />
                                    ) : (
                                      <Copy className="h-3 w-3 text-slate-500" />
                                    )}
                                  </Button>
                                </div>

                                {/* Status */}
                                <div>
                                  {c.status === "Paid" && c.txHash ? (
                                    <a
                                      href={getExplorerTxUrl(c.txHash, activeBatch?.chainId)}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="text-emerald-400 inline-flex items-center gap-1 hover:underline font-semibold text-[10px] bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 rounded-full"
                                    >
                                      Mined
                                      <ExternalLink className="h-2.5 w-2.5 shrink-0" />
                                    </a>
                                  ) : c.status === "Failed" ? (
                                    <span className="text-rose-400 bg-rose-500/10 border border-rose-500/20 px-2 py-0.5 rounded-full font-semibold text-[10px]" title={c.errorMsg}>
                                      Failed
                                    </span>
                                  ) : c.status === "Pending" ? (
                                    <span className="text-amber-400 bg-amber-500/10 border border-amber-500/20 px-2 py-0.5 rounded-full font-semibold inline-flex items-center gap-1 text-[10px]">
                                      <Loader2 className="h-2.5 w-2.5 animate-spin" />
                                      Mining
                                    </span>
                                  ) : (
                                    <span className="text-slate-500 bg-slate-500/5 border border-white/5 px-2 py-0.5 rounded-full text-[10px]">
                                      Unpaid
                                    </span>
                                  )}
                                </div>

                                {/* Salary */}
                                <div className="text-right font-semibold text-white">
                                  {c.salaryAmount.toLocaleString()} USDC
                                </div>
                              </div>
                            ))}

                          </div>
                        </div>
                      </CardContent>
                    </Card>

                  </div>
                )}

                {/* ── 5. Payroll Run History ──────────────────────────── */}
                <Card className="glass-card-component">
                  <CardHeader className="pb-3 flex flex-row items-center justify-between space-y-0">
                    <div>
                      <CardTitle className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                        Payroll Run History
                      </CardTitle>
                      <CardDescription className="text-[10px] text-slate-500">
                        Historical roster compilations and executions
                      </CardDescription>
                    </div>
                    {batches.length > 0 && (
                      <div className="text-[10px] font-semibold text-[#4f8cff] bg-[#6d5dfc]/10 border border-[#6d5dfc]/15 px-2.5 py-0.5 rounded-full shrink-0">
                        {batches.length} runs
                      </div>
                    )}
                  </CardHeader>
                  <CardContent className="pt-2">
                    {batches.length === 0 ? (
                      <div className="text-center py-12 border border-white/5 rounded-2xl bg-white/[0.01] p-6">
                        <History className="h-10 w-10 text-slate-600 mx-auto mb-3" />
                        <p className="text-sm font-semibold text-slate-300">No payroll history yet.</p>
                        <p className="text-xs text-slate-500 mt-1 max-w-xs mx-auto">
                          Generate your first payroll run using the builder tab card above.
                        </p>
                      </div>
                    ) : (
                      <div className="grid gap-3 grid-cols-1 sm:grid-cols-2 lg:grid-cols-1">
                        {batches.map((b) => {
                          const isActive = b.id === activeBatchId;
                          return (
                            <div
                              key={b.id}
                              onClick={() => {
                                if (isActionPending) return;
                                setActiveBatchId(b.id);
                                setError(null);
                                setSuccess(null);
                              }}
                              className={cn(
                                "flex items-center justify-between border rounded-xl px-4 py-3.5 cursor-pointer hover:-translate-y-0.5 transition-all duration-300 group",
                                isActive
                                  ? "border-[#6d5dfc]/40 bg-[#6d5dfc]/10 hover:bg-[#6d5dfc]/12 shadow-[0_0_12px_rgba(109,93,252,0.15)]"
                                  : "border-white/5 hover:border-white/12 bg-white/[0.01] hover:bg-white/[0.03]",
                                isActionPending && "opacity-50 cursor-not-allowed pointer-events-none"
                              )}
                            >
                              <div className="space-y-1 min-w-0 pr-2">
                                <div className="flex items-center gap-2">
                                  <p className="font-semibold text-white text-sm truncate">{b.month}</p>
                                  {isLegacyTestnetBatch(b) ? (
                                    <span className="text-[9px] px-1.5 py-0 rounded bg-amber-500/10 text-amber-300 border border-amber-500/20 shrink-0">
                                      Testnet
                                    </span>
                                  ) : (
                                    <span className="text-[9px] px-1.5 py-0 rounded bg-emerald-500/10 text-emerald-300 border border-emerald-500/20 shrink-0">
                                      Mainnet
                                    </span>
                                  )}
                                </div>
                                <p className="text-[10px] text-slate-400">
                                  {b.recipientsCount} Recipients · {b.totalAmount.toLocaleString()} USDC
                                </p>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <Badge
                                  variant={
                                    b.status === "Paid" ? "success" :
                                    b.status === "Partially Paid" ? "warning" :
                                    b.status === "Approved" ? "blue" : "secondary"
                                  }
                                >
                                  {b.status}
                                </Badge>
                                <button
                                  disabled={isActionPending}
                                  className="p-1 rounded bg-white/5 border border-white/5 hover:bg-white/10 hover:border-white/12 text-slate-400 group-hover:text-white transition-colors"
                                >
                                  <ArrowRight className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </CardContent>
                </Card>

              </div>

            </div>
          </>
        )}

        {/* Payout Execution & Review Modal (Functional parity preserved) */}
        {isPayoutModalOpen && activeBatch && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            {/* Backdrop */}
            <div
              className="absolute inset-0 bg-black/70 backdrop-blur-sm cursor-pointer animate-fade-in"
              onClick={() => !isExecuting && setIsPayoutModalOpen(false)}
            />

            {/* Modal Card */}
            <div className="w-full max-w-xl relative z-10 rounded-2xl border border-white/12 bg-[#060f24]/95 backdrop-blur-xl p-6 shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200">
              <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-[#6d5dfc] via-[#6d5dfc] to-[#4f8cff]" />

              <div className="flex items-center justify-between mb-4">
                <div>
                  <h3 className="text-lg font-bold text-white">Confirm Payroll Payouts</h3>
                  <p className="text-xs text-slate-400 mt-1">
                    Batch USDC execution through the ArcPayroll smart contract on Arc Mainnet (Chain ID 5042).
                  </p>
                </div>
                {!isExecuting && (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-8 w-8 p-0 hover:bg-white/10"
                    onClick={() => setIsPayoutModalOpen(false)}
                  >
                    <X className="h-4.5 w-4.5 text-slate-400" />
                  </Button>
                )}
              </div>

              {payoutError && (
                <div className="mb-4 text-xs text-rose-400 bg-rose-500/10 border border-rose-500/20 rounded-xl p-3 flex gap-2">
                  <AlertOctagon className="h-4.5 w-4.5 shrink-0 text-rose-400 mt-0.5" />
                  <span>{payoutError}</span>
                </div>
              )}

              {/* Mainnet Preflight Status */}
              {preflightStatus.state !== "idle" && (
                <div
                  className={cn(
                    "mb-4 text-xs rounded-xl p-3 flex gap-2 border",
                    preflightStatus.state === "passed"
                      ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-300"
                      : preflightStatus.state === "checking"
                      ? "bg-blue-500/10 border-blue-500/20 text-blue-300"
                      : "bg-rose-500/10 border-rose-500/20 text-rose-300"
                  )}
                >
                  {preflightStatus.state === "checking" ? (
                    <Loader2 className="h-4 w-4 shrink-0 animate-spin mt-0.5" />
                  ) : preflightStatus.state === "passed" ? (
                    <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5" />
                  ) : (
                    <AlertOctagon className="h-4 w-4 shrink-0 mt-0.5" />
                  )}
                  <span>{preflightStatus.message}</span>
                </div>
              )}

              {/* Founder wallet balance info */}
              <div className="mb-4 rounded-xl border border-white/8 bg-white/5 p-4 grid grid-cols-2 gap-4 text-sm">
                <div>
                  <p className="text-slate-500 text-xs">WALLET USDC BALANCE (ARC MAINNET)</p>
                  <p className={cn(
                    "font-bold mt-1",
                    isConnected ? "gradient-text inline-block" : "text-white"
                  )}>
                    {!isConnected
                      ? "Wallet Disconnected"
                      : `${usdcBalanceFormatted.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USDC`}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500 text-xs">TOTAL PAYROLL AMOUNT</p>
                  <p className="font-bold gradient-text inline-block mt-1">
                    {activeBatch.totalAmount.toLocaleString()} USDC
                  </p>
                </div>
                <div className="col-span-2 pt-2 border-t border-white/5 text-[11px] font-mono text-slate-400 flex flex-col gap-1">
                  <div className="flex justify-between gap-2">
                    <span className="font-sans text-slate-500">USDC Token:</span>
                    <span className="truncate">{activeUsdcAddress}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="font-sans text-slate-500">Payroll Contract:</span>
                    <span className="truncate">{isContractConfigured ? activePayrollAddress : "Not configured"}</span>
                  </div>
                </div>
              </div>

              {/* Warning for insufficient balance */}
              {isConnected && usdcBalance !== undefined && usdcBalanceFormatted < activeBatch.totalAmount && (
                <div className="mb-4 text-xs text-rose-400 bg-rose-500/10 border border-rose-500/20 rounded-xl p-3 flex gap-2">
                  <AlertCircle className="h-5 w-5 shrink-0 text-rose-400 mt-0.5" />
                  <p className="leading-relaxed">
                    <strong>Insufficient Mainnet USDC:</strong> Your Arc Mainnet USDC balance is less than the total payroll amount. Fund your wallet with USDC on Arc Mainnet before executing.
                  </p>
                </div>
              )}

              {/* Recipient Roster inside Modal */}
              <div className="max-h-[200px] overflow-y-auto border border-white/5 rounded-xl pr-1 space-y-1.5 p-2 bg-black/20">
                <div className="grid grid-cols-[1.5fr_1.5fr_1fr] px-3 py-1.5 text-[10px] font-semibold text-slate-500">
                  <span>RECIPIENT</span>
                  <span>WALLET ADDRESS</span>
                  <span className="text-right">SALARY</span>
                </div>
                {activeBatch.contributors.map((c, index) => {
                  const isCurrent = currentExecutionIndex === index;
                  return (
                    <div
                      key={c.id}
                      className={cn(
                        "grid grid-cols-[1.5fr_1.5fr_1fr] items-center px-3 py-2 text-xs border border-transparent rounded-lg transition-all",
                        isCurrent ? "bg-[#6d5dfc]/10 border-[#6d5dfc]/20" : "bg-white/[0.01]"
                      )}
                    >
                      <div className="truncate pr-1">
                        <p className="font-semibold text-white truncate">{c.fullName}</p>
                        {c.frequency && c.scheduledDate ? (
                          <p className="text-[9px] text-[#4f8cff] truncate mt-0.5 font-medium">
                            {c.frequency} (Due {c.scheduledDate})
                          </p>
                        ) : (
                          <p className="text-[10px] text-slate-400 truncate">{c.role}</p>
                        )}
                      </div>
                      <span className="font-mono text-slate-400 text-[10px]">
                        {shortenAddress(c.walletAddress)}
                      </span>
                      <div className="text-right flex items-center justify-end gap-1.5 font-semibold text-white">
                        <span>{c.salaryAmount.toLocaleString()} USDC</span>
                        {c.status === "Paid" && (
                          <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                        )}
                        {c.status === "Failed" && (
                          <span title={c.errorMsg} className="shrink-0">
                            <AlertOctagon className="h-4 w-4 text-rose-400" />
                          </span>
                        )}
                        {c.status === "Pending" && (
                          <Loader2 className="h-4 w-4 text-amber-400 animate-spin shrink-0" />
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Footer Actions */}
              <div className="flex justify-end gap-3 pt-4 border-t border-white/5 mt-6">
                {!isConnected ? (
                  <div className="text-xs text-amber-400 bg-amber-500/5 border border-amber-500/10 rounded-lg p-2.5 w-full text-center">
                    Please connect your wallet in the header navigation to execute payouts.
                  </div>
                ) : !isWalletOnSelectedChain ? (
                  <div className="flex flex-col gap-3 w-full">
                    <div className="text-xs text-amber-400 bg-amber-500/10 border border-amber-500/20 rounded-xl p-3 text-center leading-relaxed">
                      Wallet is not on Arc Mainnet (Chain ID 5042). Switch to Arc Mainnet to execute real USDC payroll payouts.
                    </div>
                    <div className="flex justify-end gap-3">
                      <Button
                        variant="outline"
                        onClick={() => setIsPayoutModalOpen(false)}
                        disabled={isExecuting}
                      >
                        Cancel
                      </Button>
                      <Button
                        onClick={handleSwitchToArcMainnet}
                        disabled={isActionPending}
                        className="btn-electric"
                      >
                        {isSwitching || isNetworkSettingUp ? "Switching..." : `Switch to ${activeChainConfig.name}`}
                      </Button>
                    </div>
                  </div>
                ) : (
                  <>
                    {!isExecuting ? (
                      <>
                        <Button
                          variant="outline"
                          onClick={() => setIsPayoutModalOpen(false)}
                        >
                          Cancel
                        </Button>
                        <Button
                          onClick={handleExecutePayout}
                          disabled={
                            isActionPending ||
                            preflightStatus.state !== "passed" ||
                            contractVerification.status !== "verified"
                          }
                          className="btn-electric gap-2"
                        >
                          <Send className="h-4 w-4" />
                          Confirm & Execute Payouts
                        </Button>
                      </>
                    ) : (
                      <div className="flex items-center gap-2 text-xs text-slate-400 font-medium">
                        <Loader2 className="h-4 w-4 animate-spin text-[#4f8cff]" />
                        <span>
                          {currentExecutionIndex === -2 ? (
                            "Approving USDC allowance..."
                          ) : (
                            `Executing batch payroll through ${activeChainConfig.contractName} contract...`
                          )}
                        </span>
                      </div>
                    )}
                  </>
                )}
              </div>

            </div>
          </div>
        )}

      </div>
    </AppShell>
  );
}
