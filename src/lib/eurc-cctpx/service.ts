import {
  BridgeKit,
  TransferSpeed,
  type BridgeResult,
  type EstimateResult,
  type RetryContext,
} from "@circle-fin/bridge-kit";
import {
  createViemAdapterFromProvider,
  type ViemAdapter,
} from "@circle-fin/adapter-viem-v2";
import {
  CCTPXBridgingProvider,
  isQuoteFresh,
  NATIVE_FEE_TOKEN,
  type CCTPXActions,
  type CCTPXForwardState,
  type CCTPXTokenRegistryFetcher,
  type QuoteEnvelope,
} from "@circle-fin/provider-cctpx";
import {
  erc20Abi,
  formatUnits,
  isAddress,
  parseUnits,
  zeroAddress,
  type Chain,
  type EIP1193Provider,
  type PublicClient,
} from "viem";
import { arcMainnetPublicClient } from "../arc-mainnet-client";
import { baseMainnetPublicClient } from "../base-client";
import { isUserRejectionError, parseChainId } from "../network-switch";
import {
  CIRCLE_IRIS_CCTPX_BASE_URL,
  EURC_ASSET_DECIMALS,
  EURC_ASSET_SYMBOL,
  EURC_MAINNET_CHAINS,
  EURC_MIN_AMOUNT_ATOMIC,
  type EurcChainKey,
} from "./config";
import {
  resolveEurcRouteFromRegistry,
  validateEurcTokenManagerSpender,
  type EurcRouteResolution,
} from "./registry";

export type EurcBridgeStage =
  | "idle"
  | "estimating"
  | "ready"
  | "approving"
  | "approvingFee"
  | "transferring"
  | "attesting"
  | "forwarding"
  | "complete"
  | "recoverable"
  | "failed";

export interface ParsedEurcAmount {
  atomicUnits: bigint;
  normalized: string;
}

export interface EurcQuoteValidationResult {
  valid: boolean;
  expired: boolean;
  reason?: string;
}

export interface EurcBridgeEstimate {
  sourceChain: EurcChainKey;
  destinationChain: EurcChainKey;
  amount: string;
  amountAtomic: bigint;
  estimatedOutput: string;
  recipientAddress: `0x${string}`;
  tokenId: `0x${string}`;
  tokenManagerAddress: `0x${string}`;
  cctsServiceAddress: `0x${string}`;
  feeAmountFormatted: string;
  feeTokenSymbol: string;
  feeTokenAddress: `0x${string}`;
  feeTotalAtomic: bigint;
  isNativeFee: boolean;
  expiresAt: number;
  expiryMode: "TIMESTAMP" | "BLOCK_NUMBER";
  expiresAtBlock?: number;
  quote: QuoteEnvelope;
  route: Extract<EurcRouteResolution, { status: "supported" }>;
}

export interface EurcBridgeProgressEvent {
  stage: EurcBridgeStage;
  approveTxHash?: `0x${string}`;
  approveFeeTxHash?: `0x${string}`;
  sourceTxHash?: `0x${string}`;
  destinationTxHash?: `0x${string}`;
  attestation?: string;
  forwardState?: CCTPXForwardState;
}

export interface EurcBridgeExecutionResult {
  state: "success" | "pending" | "error";
  sourceChain: EurcChainKey;
  destinationChain: EurcChainKey;
  amount: string;
  recipientAddress: `0x${string}`;
  tokenId: `0x${string}`;
  approveTxHash?: `0x${string}`;
  sourceTxHash?: `0x${string}`;
  destinationTxHash?: `0x${string}`;
  forwardState?: CCTPXForwardState;
  feeAmountFormatted: string;
  feeTokenSymbol: string;
  warnings: string[];
  errorMessage?: string;
  userRejected?: boolean;
  supportsRetry: boolean;
  hasOutstandingTransfer: boolean;
  rawResult?: BridgeResult<string>;
}

export interface EurcBalancesSnapshot {
  eurcBalance: string;
  eurcBalanceAtomic: bigint;
  nativeBalance: string;
  nativeBalanceAtomic: bigint;
  nativeSymbol: "USDC" | "ETH";
  tokenDecimals: number;
}

export type MinimalWalletProvider = {
  request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
};

export type EurcKitLike = Pick<BridgeKit, "estimate" | "bridge" | "retry" | "on" | "off">;

export type EurcRetryInspector = Pick<
  CCTPXBridgingProvider,
  "supportsRetry" | "hasOutstandingTransfer"
>;

export class EurcBridgeError extends Error {
  readonly code: string;
  readonly userRejected: boolean;
  readonly retryable: boolean;

  constructor(
    message: string,
    options: { code: string; userRejected?: boolean; retryable?: boolean }
  ) {
    super(message);
    this.name = "EurcBridgeError";
    this.code = options.code;
    this.userRejected = options.userRejected ?? false;
    this.retryable = options.retryable ?? false;
  }
}

/**
 * Strictly parses a decimal EURC string using exact bigint scaling (6 decimals).
 * Never uses floating-point arithmetic on token amounts.
 */
export function parseEurcAmountStrict(input: string): ParsedEurcAmount {
  const trimmed = input.trim();
  if (!trimmed || !/^\d+(\.\d{1,6})?$/.test(trimmed)) {
    throw new EurcBridgeError(
      "Enter a valid EURC amount with up to 6 decimal places.",
      { code: "INVALID_AMOUNT" }
    );
  }

  let atomicUnits: bigint;
  try {
    atomicUnits = parseUnits(trimmed, EURC_ASSET_DECIMALS);
  } catch {
    throw new EurcBridgeError("Invalid EURC amount format.", {
      code: "INVALID_AMOUNT",
    });
  }

  if (atomicUnits <= BigInt(0)) {
    throw new EurcBridgeError("EURC amount must be greater than zero.", {
      code: "INVALID_AMOUNT",
    });
  }

  if (atomicUnits < EURC_MIN_AMOUNT_ATOMIC) {
    throw new EurcBridgeError("Minimum EURC bridge amount is 0.01 EURC.", {
      code: "AMOUNT_BELOW_MINIMUM",
    });
  }

  return {
    atomicUnits,
    normalized: formatUnits(atomicUnits, EURC_ASSET_DECIMALS),
  };
}

/**
 * Validates a Circle CCTPx QuoteEnvelope structurally and checks wall-clock expiry.
 */
export function validateQuoteEnvelopeForExecution(
  quote: QuoteEnvelope | undefined | null,
  nowSeconds?: number
): EurcQuoteValidationResult {
  if (!quote || typeof quote !== "object") {
    return {
      valid: false,
      expired: false,
      reason: "Missing Circle CCTPx fee quote. Fetch a fresh quote before bridging.",
    };
  }

  if (typeof quote.signedQuote !== "string" || !quote.signedQuote.startsWith("0x")) {
    return {
      valid: false,
      expired: false,
      reason: "Malformed CCTPx signed quote payload.",
    };
  }

  if (typeof quote.feeToken !== "string" || !isAddress(quote.feeToken)) {
    return {
      valid: false,
      expired: false,
      reason: "Invalid fee token in CCTPx quote.",
    };
  }

  if (typeof quote.totalAmount !== "string" || !/^\d+$/.test(quote.totalAmount)) {
    return {
      valid: false,
      expired: false,
      reason: "Invalid fee total amount in CCTPx quote.",
    };
  }

  if (
    typeof quote.expiresAt !== "number" ||
    !Number.isFinite(quote.expiresAt) ||
    quote.expiresAt <= 0
  ) {
    return {
      valid: false,
      expired: false,
      reason: "Missing quote expiry timestamp.",
    };
  }

  if (!Array.isArray(quote.items) || quote.items.length === 0) {
    return {
      valid: false,
      expired: false,
      reason: "CCTPx quote contains no fee breakdown items.",
    };
  }

  if (!isQuoteFresh(quote, nowSeconds)) {
    return {
      valid: false,
      expired: true,
      reason: "Circle CCTPx quote has expired. Refresh the quote before submitting.",
    };
  }

  return { valid: true, expired: false };
}

export function getPublicClientForEurcChain(chainKey: EurcChainKey): PublicClient {
  if (chainKey === "Arc Mainnet") {
    return arcMainnetPublicClient as unknown as PublicClient;
  }
  return baseMainnetPublicClient as unknown as PublicClient;
}

/**
 * Reads on-chain EURC token balance, native gas/fee currency balance, and verifies 6-decimal EURC token precision.
 */
export async function fetchEurcAndNativeBalances(
  chainKey: EurcChainKey,
  walletAddress: `0x${string}`,
  clientOverride?: PublicClient
): Promise<EurcBalancesSnapshot> {
  const chainCfg = EURC_MAINNET_CHAINS[chainKey];
  const client = clientOverride ?? getPublicClientForEurcChain(chainKey);

  const [eurcBalanceAtomic, decimalsOnChain, nativeBalanceAtomic] = await Promise.all([
    client.readContract({
      address: chainCfg.eurcAddress,
      abi: erc20Abi,
      functionName: "balanceOf",
      args: [walletAddress],
    }),
    client.readContract({
      address: chainCfg.eurcAddress,
      abi: erc20Abi,
      functionName: "decimals",
    }),
    client.getBalance({ address: walletAddress }),
  ]);

  const tokenDecimals = Number(decimalsOnChain);
  if (tokenDecimals !== EURC_ASSET_DECIMALS) {
    throw new EurcBridgeError(
      `EURC contract decimals mismatch on ${chainKey}: got ${tokenDecimals}, expected ${EURC_ASSET_DECIMALS}.`,
      { code: "DECIMALS_MISMATCH" }
    );
  }

  return {
    eurcBalance: formatUnits(eurcBalanceAtomic, EURC_ASSET_DECIMALS),
    eurcBalanceAtomic,
    nativeBalance: formatUnits(nativeBalanceAtomic, 18),
    nativeBalanceAtomic,
    nativeSymbol: chainCfg.gasToken,
    tokenDecimals,
  };
}

/**
 * Creates a browser ViemAdapter bound to the connected EIP-1193 wallet and resilient Arc/Base RPC clients.
 */
export async function createBrowserEurcAdapter(
  provider: MinimalWalletProvider
): Promise<ViemAdapter> {
  return createViemAdapterFromProvider({
    provider: provider as unknown as EIP1193Provider,
    getPublicClient: ({ chain }: { chain: Chain }) => {
      if (chain.id === EURC_MAINNET_CHAINS["Arc Mainnet"].chainId) {
        return arcMainnetPublicClient as unknown as PublicClient;
      }
      if (chain.id === EURC_MAINNET_CHAINS["Base Mainnet"].chainId) {
        return baseMainnetPublicClient as unknown as PublicClient;
      }
      throw new EurcBridgeError(
        `Unsupported public client request for chain ID ${chain.id}.`,
        { code: "UNSUPPORTED_CHAIN" }
      );
    },
  });
}

export function createEurcBridgeKit(): {
  kit: BridgeKit;
  provider: EurcRetryInspector;
} {
  const kit = new BridgeKit({
    disableErrorReporting: true,
    disableAnalytics: true,
  });

  const embeddedProvider = kit.providers.find(
    (p): p is CCTPXBridgingProvider => p.name === "CCTPXBridgingProvider"
  );
  const provider: EurcRetryInspector =
    embeddedProvider ?? new CCTPXBridgingProvider();

  return { kit, provider };
}

function isQuoteEnvelopeShape(value: unknown): value is QuoteEnvelope {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<QuoteEnvelope>;
  return (
    typeof candidate.signedQuote === "string" &&
    typeof candidate.expiresAt === "number" &&
    typeof candidate.feeToken === "string" &&
    typeof candidate.totalAmount === "string"
  );
}

/**
 * Resolves the production CCTPx route and fetches a signed fee quote using Circle's official SDK.
 */
export async function estimateEurcBridge(params: {
  sourceChain: EurcChainKey | string;
  destinationChain: EurcChainKey | string;
  amount: string;
  recipientAddress: string;
  walletProvider: MinimalWalletProvider;
  registryFetcher?: Pick<CCTPXTokenRegistryFetcher, "getBlocking" | "refresh">;
  kitFactory?: () => EurcKitLike;
  adapterFactory?: (provider: MinimalWalletProvider) => Promise<unknown>;
  nowSeconds?: number;
}): Promise<EurcBridgeEstimate> {
  const {
    sourceChain,
    destinationChain,
    amount,
    recipientAddress,
    walletProvider,
    registryFetcher,
    kitFactory,
    adapterFactory,
    nowSeconds,
  } = params;

  const { atomicUnits, normalized } = parseEurcAmountStrict(amount);

  if (!recipientAddress || !isAddress(recipientAddress) || recipientAddress.toLowerCase() === zeroAddress) {
    throw new EurcBridgeError("Invalid destination recipient address.", {
      code: "INVALID_RECIPIENT",
    });
  }

  const route = await resolveEurcRouteFromRegistry({
    sourceChain,
    destinationChain,
    registryFetcher,
  });

  if (route.status === "unavailable") {
    throw new EurcBridgeError(route.reason, {
      code: "REGISTRY_UNAVAILABLE",
      retryable: true,
    });
  }

  if (route.status === "unsupported") {
    throw new EurcBridgeError(route.reason, {
      code: "UNSUPPORTED_ROUTE",
    });
  }

  const adapter = adapterFactory
    ? await adapterFactory(walletProvider)
    : await createBrowserEurcAdapter(walletProvider);

  const kit: EurcKitLike = kitFactory ? kitFactory() : createEurcBridgeKit().kit;

  const estimateRaw = (await kit.estimate({
    from: {
      adapter: adapter as ViemAdapter,
      chain: route.sourceConfig.sdkChain,
    },
    to: {
      chain: route.destinationConfig.sdkChain,
      recipientAddress,
      useForwarder: true,
    },
    amount: normalized,
    token: EURC_ASSET_SYMBOL,
    config: {
      transferSpeed: TransferSpeed.FAST,
    },
  } as Parameters<EurcKitLike["estimate"]>[0])) as EstimateResult<string, string, unknown>;

  if (!isQuoteEnvelopeShape(estimateRaw.quote)) {
    throw new EurcBridgeError(
      "Circle CCTPx estimate did not return a signed fee quote.",
      { code: "MISSING_QUOTE", retryable: true }
    );
  }

  const quoteValidation = validateQuoteEnvelopeForExecution(estimateRaw.quote, nowSeconds);
  if (!quoteValidation.valid) {
    throw new EurcBridgeError(quoteValidation.reason || "Invalid CCTPx quote.", {
      code: quoteValidation.expired ? "QUOTE_EXPIRED" : "INVALID_QUOTE",
      retryable: quoteValidation.expired,
    });
  }

  const quote = estimateRaw.quote;
  const feeTotalAtomic = BigInt(quote.totalAmount);
  const isNativeFee = quote.feeToken.toLowerCase() === NATIVE_FEE_TOKEN.toLowerCase();

  let feeTokenSymbol: string = route.sourceConfig.gasToken;
  let feeAmountFormatted: string;

  if (isNativeFee) {
    feeTokenSymbol = route.sourceConfig.gasToken;
    feeAmountFormatted = formatUnits(feeTotalAtomic, 18);
  } else if (quote.feeToken.toLowerCase() === route.sourceConfig.eurcAddress.toLowerCase()) {
    feeTokenSymbol = EURC_ASSET_SYMBOL;
    feeAmountFormatted = formatUnits(feeTotalAtomic, EURC_ASSET_DECIMALS);
  } else {
    const sdkFee = estimateRaw.fees?.[0];
    feeTokenSymbol = sdkFee?.token || "ERC20";
    feeAmountFormatted = sdkFee?.amount ?? quote.totalAmount;
  }

  return {
    sourceChain: route.sourceConfig.name,
    destinationChain: route.destinationConfig.name,
    amount: normalized,
    amountAtomic: atomicUnits,
    estimatedOutput: normalized,
    recipientAddress: recipientAddress as `0x${string}`,
    tokenId: route.tokenId,
    tokenManagerAddress: route.tokenManagerAddress,
    cctsServiceAddress: route.cctsServiceAddress,
    feeAmountFormatted,
    feeTokenSymbol,
    feeTokenAddress: quote.feeToken,
    feeTotalAtomic,
    isNativeFee,
    expiresAt: quote.expiresAt,
    expiryMode: quote.expiryMode,
    expiresAtBlock: quote.expiresAtBlock,
    quote,
    route,
  };
}

/**
 * Verifies live connected EIP-1193 provider chain ID and active account match expectations.
 */
export async function verifyConnectedWalletContext(params: {
  walletProvider: MinimalWalletProvider;
  expectedChainId: number;
  expectedAddress: string;
}): Promise<void> {
  const { walletProvider, expectedChainId, expectedAddress } = params;

  const [chainHex, accountsRaw] = await Promise.all([
    walletProvider.request({ method: "eth_chainId" }),
    walletProvider.request({ method: "eth_accounts" }),
  ]);

  const activeChainId = parseChainId(chainHex);
  if (activeChainId !== expectedChainId) {
    throw new EurcBridgeError(
      `Wallet is on chain ID ${activeChainId ?? "unknown"}. Switch to chain ID ${expectedChainId} before bridging EURC.`,
      { code: "WRONG_NETWORK" }
    );
  }

  const accounts = Array.isArray(accountsRaw) ? accountsRaw : [];
  const activeAccount = typeof accounts[0] === "string" ? accounts[0] : "";
  if (!activeAccount) {
    throw new EurcBridgeError("Wallet disconnected. Reconnect your wallet to continue.", {
      code: "WALLET_DISCONNECTED",
    });
  }

  if (activeAccount.toLowerCase() !== expectedAddress.toLowerCase()) {
    throw new EurcBridgeError(
      "Connected wallet account changed during the operation. Review details and try again.",
      { code: "ACCOUNT_CHANGED" }
    );
  }
}

/**
 * Executes an isolated EURC CCTPx transfer through Circle's BridgeKit / CCTPXBridgingProvider.
 * Validates chain ID, wallet account, route & TokenManager spender, balances, and quote freshness.
 */
export async function executeEurcBridge(params: {
  sourceChain: EurcChainKey | string;
  destinationChain: EurcChainKey | string;
  amount: string;
  recipientAddress: string;
  walletAddress: `0x${string}`;
  walletProvider: MinimalWalletProvider;
  estimate: EurcBridgeEstimate;
  onProgress?: (event: EurcBridgeProgressEvent) => void;
  sourcePublicClient?: PublicClient;
  registryFetcher?: Pick<CCTPXTokenRegistryFetcher, "getBlocking" | "refresh">;
  kitFactory?: () => { kit: EurcKitLike; provider: EurcRetryInspector };
  adapterFactory?: (provider: MinimalWalletProvider) => Promise<unknown>;
  nowSeconds?: number;
}): Promise<EurcBridgeExecutionResult> {
  const {
    sourceChain,
    destinationChain,
    amount,
    recipientAddress,
    walletAddress,
    walletProvider,
    estimate,
    onProgress,
    sourcePublicClient,
    registryFetcher,
    kitFactory,
    adapterFactory,
    nowSeconds,
  } = params;

  const { atomicUnits, normalized } = parseEurcAmountStrict(amount);

  if (!recipientAddress || !isAddress(recipientAddress) || recipientAddress.toLowerCase() === zeroAddress) {
    throw new EurcBridgeError("Invalid destination recipient address.", {
      code: "INVALID_RECIPIENT",
    });
  }

  // Re-validate quote freshness and matching transfer parameters before touching the wallet
  const quoteCheck = validateQuoteEnvelopeForExecution(estimate?.quote, nowSeconds);
  if (!quoteCheck.valid) {
    throw new EurcBridgeError(quoteCheck.reason || "CCTPx quote invalid.", {
      code: quoteCheck.expired ? "QUOTE_EXPIRED" : "INVALID_QUOTE",
      retryable: quoteCheck.expired,
    });
  }

  if (
    estimate.sourceChain !== sourceChain ||
    estimate.destinationChain !== destinationChain ||
    estimate.amount !== normalized ||
    estimate.recipientAddress.toLowerCase() !== recipientAddress.toLowerCase()
  ) {
    throw new EurcBridgeError(
      "Transfer parameters changed after the quote was fetched. Refresh quote before continuing.",
      { code: "QUOTE_MISMATCH", retryable: true }
    );
  }

  const route = await resolveEurcRouteFromRegistry({
    sourceChain,
    destinationChain,
    registryFetcher,
  });

  if (route.status !== "supported") {
    throw new EurcBridgeError(route.reason, {
      code: route.status === "unavailable" ? "REGISTRY_UNAVAILABLE" : "UNSUPPORTED_ROUTE",
      retryable: route.status === "unavailable",
    });
  }

  if (!validateEurcTokenManagerSpender(route.tokenManagerAddress, route.sourceConfig.eurcAddress)) {
    throw new EurcBridgeError("Invalid EURC TokenManager approval spender.", {
      code: "INVALID_SPENDER",
    });
  }

  // Verify live wallet network & active account
  await verifyConnectedWalletContext({
    walletProvider,
    expectedChainId: route.sourceConfig.chainId,
    expectedAddress: walletAddress,
  });

  // Verify on-chain EURC balance (6 decimals) and native/fee balance using bigint arithmetic
  const balances = await fetchEurcAndNativeBalances(
    route.sourceConfig.name,
    walletAddress,
    sourcePublicClient
  );

  if (balances.eurcBalanceAtomic < atomicUnits) {
    throw new EurcBridgeError(
      `Insufficient EURC balance on ${route.sourceConfig.name}. Have ${balances.eurcBalance} EURC, need ${normalized} EURC.`,
      { code: "INSUFFICIENT_BALANCE" }
    );
  }

  if (estimate.isNativeFee) {
    if (balances.nativeBalanceAtomic < estimate.feeTotalAtomic) {
      throw new EurcBridgeError(
        `Insufficient ${route.sourceConfig.gasToken} on ${route.sourceConfig.name} for CCTPx forwarding fee (${estimate.feeAmountFormatted} ${estimate.feeTokenSymbol} required).`,
        { code: "INSUFFICIENT_FEE_BALANCE" }
      );
    }
  } else {
    const client = sourcePublicClient ?? getPublicClientForEurcChain(route.sourceConfig.name);
    const feeTokenBal = await client.readContract({
      address: estimate.feeTokenAddress,
      abi: erc20Abi,
      functionName: "balanceOf",
      args: [walletAddress],
    });
    if (feeTokenBal < estimate.feeTotalAtomic) {
      throw new EurcBridgeError(
        `Insufficient ${estimate.feeTokenSymbol} balance for CCTPx protocol fee.`,
        { code: "INSUFFICIENT_FEE_BALANCE" }
      );
    }
  }

  const adapter = adapterFactory
    ? await adapterFactory(walletProvider)
    : await createBrowserEurcAdapter(walletProvider);

  const { kit, provider } = kitFactory ? kitFactory() : createEurcBridgeKit();

  const progressState: EurcBridgeProgressEvent = { stage: "approving" };
  onProgress?.({ ...progressState });

  type ActionPayload = CCTPXActions[keyof CCTPXActions];
  const eventHandler = (payload: unknown) => {
    if (!payload || typeof payload !== "object") return;
    const action = payload as ActionPayload;
    if (action.method === "approve") {
      progressState.approveTxHash = action.values.transactionHash as `0x${string}`;
      progressState.stage = "transferring";
      onProgress?.({ ...progressState });
    } else if (action.method === "approveFee") {
      progressState.approveFeeTxHash = action.values.transactionHash as `0x${string}`;
      progressState.stage = "approvingFee";
      onProgress?.({ ...progressState });
    } else if (action.method === "transfer") {
      progressState.sourceTxHash = action.values.transactionHash as `0x${string}`;
      progressState.stage = "attesting";
      onProgress?.({ ...progressState });
    } else if (action.method === "fetchAttestation") {
      progressState.attestation = action.values.attestation;
      progressState.stage = "forwarding";
      onProgress?.({ ...progressState });
    } else if (action.method === "forward") {
      if (action.values.transactionHash) {
        progressState.destinationTxHash = action.values.transactionHash as `0x${string}`;
      }
      progressState.forwardState = action.values.forwardState;
      progressState.stage = "complete";
      onProgress?.({ ...progressState });
    }
  };

  kit.on("*", eventHandler as Parameters<EurcKitLike["on"]>[1]);

  try {
    const rawResult = await kit.bridge({
      from: {
        adapter: adapter as ViemAdapter,
        chain: route.sourceConfig.sdkChain,
      },
      to: {
        chain: route.destinationConfig.sdkChain,
        recipientAddress: estimate.recipientAddress,
        useForwarder: true,
      },
      amount: normalized,
      token: EURC_ASSET_SYMBOL,
      config: {
        transferSpeed: TransferSpeed.FAST,
        // Keep sequential approve -> crossChainTransfer so a source txHash is always recorded
        // for Explorer links, transfer history, and CCTPx retry/recovery.
        batchTransactions: false,
      },
      quote: estimate.quote,
    } as Parameters<EurcKitLike["bridge"]>[0]);

    return mapRawBridgeResult({
      rawResult,
      sourceChain: route.sourceConfig.name,
      destinationChain: route.destinationConfig.name,
      amount: normalized,
      recipientAddress: estimate.recipientAddress,
      tokenId: route.tokenId,
      feeAmountFormatted: estimate.feeAmountFormatted,
      feeTokenSymbol: estimate.feeTokenSymbol,
      progressState,
      provider,
    });
  } catch (err: unknown) {
    if (isUserRejectionError(err)) {
      throw new EurcBridgeError("Wallet signature request was rejected.", {
        code: "USER_REJECTED",
        userRejected: true,
      });
    }
    const msg = err instanceof Error ? err.message : String(err);
    throw new EurcBridgeError(msg || "EURC bridge execution failed.", {
      code: "EXECUTION_FAILED",
    });
  } finally {
    kit.off("*", eventHandler as Parameters<EurcKitLike["off"]>[1]);
  }
}

/**
 * Resumes an incomplete CCTPx EURC transfer whose source crossChainTransfer transaction was broadcast.
 */
export async function retryEurcBridge(params: {
  previousResult: BridgeResult<string>;
  sourceChain: EurcChainKey;
  destinationChain: EurcChainKey;
  feeAmountFormatted: string;
  feeTokenSymbol: string;
  walletProvider: MinimalWalletProvider;
  onProgress?: (event: EurcBridgeProgressEvent) => void;
  kitFactory?: () => { kit: EurcKitLike; provider: EurcRetryInspector };
  adapterFactory?: (provider: MinimalWalletProvider) => Promise<unknown>;
}): Promise<EurcBridgeExecutionResult> {
  const {
    previousResult,
    sourceChain,
    destinationChain,
    feeAmountFormatted,
    feeTokenSymbol,
    walletProvider,
    onProgress,
    kitFactory,
    adapterFactory,
  } = params;

  const { kit, provider } = kitFactory ? kitFactory() : createEurcBridgeKit();

  if (!provider.supportsRetry(previousResult as BridgeResult<`0x${string}`>)) {
    if (provider.hasOutstandingTransfer(previousResult as BridgeResult<`0x${string}`>)) {
      throw new EurcBridgeError(
        "Transfer has an unindexed batched submission in flight. Wait for settlement before starting a new transfer.",
        { code: "OUTSTANDING_UNRESUMABLE" }
      );
    }
    throw new EurcBridgeError(
      "This failed transfer does not have a submitted source transaction to resume.",
      { code: "RETRY_NOT_SUPPORTED" }
    );
  }

  const adapter = adapterFactory
    ? await adapterFactory(walletProvider)
    : await createBrowserEurcAdapter(walletProvider);

  const progressState: EurcBridgeProgressEvent = { stage: "attesting" };
  onProgress?.({ ...progressState });

  type ActionPayload = CCTPXActions[keyof CCTPXActions];
  const eventHandler = (payload: unknown) => {
    if (!payload || typeof payload !== "object") return;
    const action = payload as ActionPayload;
    if (action.method === "fetchAttestation") {
      progressState.attestation = action.values.attestation;
      progressState.stage = "forwarding";
      onProgress?.({ ...progressState });
    } else if (action.method === "forward") {
      if (action.values.transactionHash) {
        progressState.destinationTxHash = action.values.transactionHash as `0x${string}`;
      }
      progressState.forwardState = action.values.forwardState;
      progressState.stage = "complete";
      onProgress?.({ ...progressState });
    }
  };

  kit.on("*", eventHandler as Parameters<EurcKitLike["on"]>[1]);

  try {
    const retried = await kit.retry(
      previousResult,
      {
        from: adapter as ViemAdapter,
        to: adapter as ViemAdapter,
      } as RetryContext
    );

    const routeCfg = EURC_MAINNET_CHAINS[sourceChain];
    return mapRawBridgeResult({
      rawResult: retried,
      sourceChain,
      destinationChain,
      amount: retried.amount,
      recipientAddress: (retried.destination.recipientAddress || retried.destination.address) as `0x${string}`,
      tokenId: routeCfg ? (retried.token as `0x${string}`) : (retried.token as `0x${string}`),
      feeAmountFormatted,
      feeTokenSymbol,
      progressState,
      provider,
    });
  } finally {
    kit.off("*", eventHandler as Parameters<EurcKitLike["off"]>[1]);
  }
}

function mapRawBridgeResult(input: {
  rawResult: BridgeResult<string>;
  sourceChain: EurcChainKey;
  destinationChain: EurcChainKey;
  amount: string;
  recipientAddress: `0x${string}`;
  tokenId: `0x${string}`;
  feeAmountFormatted: string;
  feeTokenSymbol: string;
  progressState: EurcBridgeProgressEvent;
  provider: EurcRetryInspector;
}): EurcBridgeExecutionResult {
  const {
    rawResult,
    sourceChain,
    destinationChain,
    amount,
    recipientAddress,
    tokenId,
    feeAmountFormatted,
    feeTokenSymbol,
    progressState,
    provider,
  } = input;

  const approveStep = rawResult.steps.find((s) => s.name === "approve");
  const transferStep = rawResult.steps.find((s) => s.name === "transfer");
  const forwardStep = rawResult.steps.find((s) => s.name === "forward");
  const failedStep = rawResult.steps.find((s) => s.state === "error");

  const approveTxHash =
    (approveStep?.txHash as `0x${string}` | undefined) ?? progressState.approveTxHash;
  const sourceTxHash =
    (transferStep?.txHash as `0x${string}` | undefined) ?? progressState.sourceTxHash;
  const destinationTxHash =
    (forwardStep?.txHash as `0x${string}` | undefined) ?? progressState.destinationTxHash;

  const warnings = (rawResult.warnings ?? [])
    .map((w) => w.message ?? w.code)
    .filter((msg): msg is string => Boolean(msg));
  const errorMessage = failedStep?.errorMessage;
  const userRejected = errorMessage ? isUserRejectionError({ message: errorMessage }) : false;

  const typedResult = rawResult as BridgeResult<`0x${string}`>;

  return {
    state: rawResult.state,
    sourceChain,
    destinationChain,
    amount,
    recipientAddress,
    tokenId,
    approveTxHash,
    sourceTxHash,
    destinationTxHash,
    forwardState: progressState.forwardState,
    feeAmountFormatted,
    feeTokenSymbol,
    warnings,
    errorMessage,
    userRejected,
    supportsRetry: provider.supportsRetry(typedResult),
    hasOutstandingTransfer: provider.hasOutstandingTransfer(typedResult),
    rawResult,
  };
}

export interface EurcReconciliationResult {
  outcome: "completed" | "failed" | "reverted" | "uncertain";
  status: "Completed" | "Failed" | "Pending";
  hasOutstandingTransfer: boolean;
  supportsRetry: boolean;
  destinationTxHash?: `0x${string}`;
  attestationStatus?: string;
  forwardState?: string;
  errorMessage?: string;
  reason?: string;
}

function normalizeValidTxHash(hash: unknown): `0x${string}` | undefined {
  if (typeof hash !== "string") return undefined;
  const trimmed = hash.trim();
  if (!/^0x[0-9a-fA-F]{64}$/.test(trimmed)) return undefined;
  return trimmed as `0x${string}`;
}

/**
 * Authoritatively reconciles an in-flight/interrupted EURC CCTPx transfer using:
 * 1) Source-chain transaction receipt (marks Failed only on definitive revert), and
 * 2) Circle IRIS `/v2/messages/{sourceDomain}?transactionHash={sourceTxHash}`.
 *
 * Strictly read-only: never submits approvals, transfers, or forwards.
 * Never marks FAILED on missing IRIS records or transient outages, and never clears
 * `hasOutstandingTransfer` unless a terminal state (`COMPLETE`/`CONFIRMED` + `forwardTxHash`,
 * `FAILED`, or reverted source receipt) is confirmed.
 */
export async function reconcileEurcTransferStatus(params: {
  sourceChain: EurcChainKey;
  sourceTxHash: string;
  fetchImpl?: typeof globalThis.fetch;
  sourcePublicClient?: Pick<PublicClient, "getTransactionReceipt">;
  irisBaseUrl?: string;
}): Promise<EurcReconciliationResult> {
  const {
    sourceChain,
    sourceTxHash,
    fetchImpl = globalThis.fetch,
    sourcePublicClient,
    irisBaseUrl = CIRCLE_IRIS_CCTPX_BASE_URL,
  } = params;

  const sourceCfg = EURC_MAINNET_CHAINS[sourceChain];
  const validSourceHash = normalizeValidTxHash(sourceTxHash);
  if (!sourceCfg || !validSourceHash) {
    return {
      outcome: "uncertain",
      status: "Pending",
      hasOutstandingTransfer: true,
      supportsRetry: Boolean(validSourceHash),
      reason: "Invalid or missing source transaction hash; transfer remains pending.",
    };
  }

  // 1. Check authoritative source transaction receipt
  const client = sourcePublicClient ?? getPublicClientForEurcChain(sourceChain);
  try {
    const receipt = await client.getTransactionReceipt({ hash: validSourceHash });
    if (receipt && receipt.status === "reverted") {
      return {
        outcome: "reverted",
        status: "Failed",
        hasOutstandingTransfer: false,
        supportsRetry: false,
        errorMessage: `Source CCTPx transfer reverted on ${sourceChain}. No EURC was bridged.`,
      };
    }
  } catch {
    // Receipt not indexed yet or transient RPC outage; never treat as failure
  }

  // 2. Query authoritative Circle IRIS /v2/messages/{domain}?transactionHash={hash}
  try {
    const url = `${irisBaseUrl}/v2/messages/${sourceCfg.domain}?transactionHash=${validSourceHash}`;
    const response = await fetchImpl(url);
    if (!response.ok) {
      return {
        outcome: "uncertain",
        status: "Pending",
        hasOutstandingTransfer: true,
        supportsRetry: true,
        reason: `Circle IRIS returned HTTP ${response.status}; transfer remains pending.`,
      };
    }

    const payload = (await response.json()) as {
      messages?: Array<{
        status?: unknown;
        forwardState?: unknown;
        forwardTxHash?: unknown;
        errorCode?: unknown;
        errorDetails?: unknown;
      }>;
    };

    const msg = Array.isArray(payload?.messages) ? payload.messages[0] : undefined;
    if (!msg) {
      return {
        outcome: "uncertain",
        status: "Pending",
        hasOutstandingTransfer: true,
        supportsRetry: true,
        reason: "Awaiting Circle IRIS indexing of source transaction.",
      };
    }

    const attestationStatus =
      typeof msg.status === "string" ? msg.status.trim().toLowerCase() : undefined;
    const forwardState =
      typeof msg.forwardState === "string" ? msg.forwardState.trim().toUpperCase() : undefined;
    const rawForwardHash = normalizeValidTxHash(msg.forwardTxHash);
    const forwardTxHash =
      rawForwardHash && rawForwardHash.toLowerCase() !== validSourceHash.toLowerCase()
        ? rawForwardHash
        : undefined;

    if (forwardState === "FAILED") {
      const detail =
        typeof msg.errorDetails === "string" && msg.errorDetails.trim()
          ? msg.errorDetails.trim()
          : typeof msg.errorCode === "string" && msg.errorCode.trim()
          ? `Forward failed (${msg.errorCode.trim()})`
          : "Circle CCTPx destination forward failed.";
      return {
        outcome: "failed",
        status: "Failed",
        hasOutstandingTransfer: false,
        supportsRetry: false,
        attestationStatus,
        forwardState: "FAILED",
        errorMessage: detail,
      };
    }

    if ((forwardState === "CONFIRMED" || forwardState === "COMPLETE") && forwardTxHash) {
      return {
        outcome: "completed",
        status: "Completed",
        hasOutstandingTransfer: false,
        supportsRetry: false,
        attestationStatus,
        forwardState,
        destinationTxHash: forwardTxHash,
      };
    }

    return {
      outcome: "uncertain",
      status: "Pending",
      hasOutstandingTransfer: true,
      supportsRetry: true,
      attestationStatus,
      forwardState,
      reason:
        forwardState === "CONFIRMED" || forwardState === "COMPLETE"
          ? "Forward state reported without a destination transaction hash yet; awaiting finality."
          : `Transfer in progress on Circle IRIS (${forwardState ?? attestationStatus ?? "indexing"}).`,
    };
  } catch (err: unknown) {
    const detail = err instanceof Error ? err.message : String(err);
    return {
      outcome: "uncertain",
      status: "Pending",
      hasOutstandingTransfer: true,
      supportsRetry: true,
      reason: `Unable to reach Circle IRIS (${detail}); transfer remains pending.`,
    };
  }
}
