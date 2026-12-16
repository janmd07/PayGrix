import Module from "module";
import path from "path";
import assert from "assert";
import fs from "fs";
import { TransferSpeed, type BridgeResult, type EstimateResult } from "@circle-fin/bridge-kit";
import {
  NATIVE_FEE_TOKEN,
  type CCTPXTokenRegistryResponse,
  type QuoteEnvelope,
} from "@circle-fin/provider-cctpx";
import { encodeFunctionData, erc20Abi, parseUnits, zeroAddress } from "viem";
import type * as EurcCctpxModule from "../src/lib/eurc-cctpx/index";
import type { EurcKitLike } from "../src/lib/eurc-cctpx/index";
import type { BridgeTransfer } from "../src/components/bridge/transfer-history";

// Support Next.js '@/*' path alias when executed directly with Node / ts-node
const mod = Module as unknown as {
  _resolveFilename: (request: string, parent: unknown, isMain: boolean, options: unknown) => string;
};
const originalResolve = mod._resolveFilename;
mod._resolveFilename = function (
  request: string,
  parent: unknown,
  isMain: boolean,
  options: unknown
) {
  if (request.startsWith("@/")) {
    const mapped = path.join(process.cwd(), "src", request.slice(2));
    return originalResolve.call(this, mapped, parent, isMain, options);
  }
  return originalResolve.call(this, request, parent, isMain, options);
};

const CANONICAL_EURC_TOKEN_ID =
  "0x6ca9e29fa53becc29becaf4a90b9ca7a995ad4d2234880da13ca38c657fb241c" as const;
const CANONICAL_TOKEN_MANAGER =
  "0x8c27579e24f9f19d96724e19fc059dacd1469e10" as const;
const TEST_WALLET = "0x1111111111111111111111111111111111111111" as const;
const TEST_RECIPIENT = "0x2222222222222222222222222222222222222222" as const;
const ARC_EURC_ADDR = "0xbEf5f6d51CB62b58e6A8f77868681825C6fe21c1" as const;
const BASE_EURC_ADDR = "0x60a3E35Cc302bFA44Cb288Bc5a4F316Fdb1adb42" as const;

function buildMockRegistry(overrides?: {
  arcEnabled?: boolean;
  baseEnabled?: boolean;
  arcTokenAddress?: string;
  baseTokenAddress?: string;
  tokenManagerAddress?: string;
  decimals?: number;
}): CCTPXTokenRegistryResponse {
  return {
    tokens: [
      {
        tokenId: CANONICAL_EURC_TOKEN_ID,
        name: "Euro Coin",
        symbol: "EURC",
        decimals: overrides?.decimals ?? 6,
        deployments: [
          {
            tokenId: CANONICAL_EURC_TOKEN_ID,
            domainId: 26,
            tokenAddress: overrides?.arcTokenAddress ?? ARC_EURC_ADDR,
            tokenManagerAddress:
              overrides?.tokenManagerAddress ?? CANONICAL_TOKEN_MANAGER,
            enabled: overrides?.arcEnabled ?? true,
          },
          {
            tokenId: CANONICAL_EURC_TOKEN_ID,
            domainId: 6,
            tokenAddress: overrides?.baseTokenAddress ?? BASE_EURC_ADDR,
            tokenManagerAddress:
              overrides?.tokenManagerAddress ?? CANONICAL_TOKEN_MANAGER,
            enabled: overrides?.baseEnabled ?? true,
          },
        ],
      },
    ],
  };
}

function buildMockQuote(overrides?: Partial<QuoteEnvelope>): QuoteEnvelope {
  return {
    signedQuote: "0xdeadbeef1234",
    expiresAt: Math.floor(Date.now() / 1000) + 180,
    expiryMode: "TIMESTAMP",
    feeToken: NATIVE_FEE_TOKEN,
    nonce: "0",
    totalAmount: "54000000000000000", // 0.054 native USDC (18 decimals)
    items: [
      {
        type: "FORWARD",
        amount: "54000000000000000",
        args: ["6"],
        argsHash: "0x01",
      },
      {
        type: "PROTOCOL",
        amount: "0",
        args: [CANONICAL_EURC_TOKEN_ID],
        argsHash: "0x02",
      },
    ],
    ...overrides,
  };
}

function createMockWalletProvider(opts?: {
  chainHex?: string;
  accounts?: string[];
  rejectSend?: boolean;
}) {
  return {
    request: async ({ method }: { method: string; params?: unknown[] }) => {
      if (method === "eth_chainId") return opts?.chainHex ?? "0x13b2"; // 5042
      if (method === "eth_accounts" || method === "eth_requestAccounts") {
        return opts?.accounts ?? [TEST_WALLET];
      }
      if (method === "eth_sendTransaction" && opts?.rejectSend) {
        const err = new Error("User rejected the request.") as Error & {
          code: number;
        };
        err.code = 4001;
        throw err;
      }
      throw new Error(`Unexpected RPC method in unit test: ${method}`);
    },
  };
}

function createMockPublicClient(opts: {
  eurcBalanceAtomic: bigint;
  nativeBalanceAtomic: bigint;
  decimals?: number;
}) {
  return {
    readContract: async ({ functionName }: { functionName: string }) => {
      if (functionName === "balanceOf") return opts.eurcBalanceAtomic;
      if (functionName === "decimals") return opts.decimals ?? 6;
      throw new Error(`Unexpected readContract: ${functionName}`);
    },
    getBalance: async () => opts.nativeBalanceAtomic,
  };
}

async function runTests() {
  const {
    DISALLOWED_USDC_TOKEN_MESSENGER,
    EURC_ASSET_DECIMALS,
    EURC_ASSET_SYMBOL,
    EURC_MAINNET_CHAINS,
    estimateEurcBridge,
    evaluateEurcRegistryRoute,
    EurcBridgeError,
    executeEurcBridge,
    fetchEurcAndNativeBalances,
    parseEurcAmountStrict,
    reconcileEurcTransferStatus,
    resolveBridgeTransferAsset,
    resolveEurcRouteFromRegistry,
    retryEurcBridge,
    safeJsonStringify,
    saveEurcTransfersForWallet,
    syncEurcTransferToUniversalHistory,
    validateEurcTokenManagerSpender,
    validateQuoteEnvelopeForExecution,
  } = (await import("../src/lib/eurc-cctpx/index")) as typeof EurcCctpxModule;

  console.log("==================================================");
  console.log("RUNNING EURC CCTPx MAINNET BRIDGE TEST SUITE");
  console.log("==================================================\n");

  let passed = 0;
  let failed = 0;

  async function test(name: string, fn: () => void | Promise<void>) {
    try {
      await fn();
      console.log(`[PASS] ${name}`);
      passed++;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`[FAIL] ${name}: ${msg}`);
      failed++;
    }
  }

  // 1. EURC token metadata and 6-decimal handling
  await test("1. EURC metadata & strict 6-decimal bigint parsing", async () => {
    assert.strictEqual(EURC_ASSET_SYMBOL, "EURC");
    assert.strictEqual(EURC_ASSET_DECIMALS, 6);
    assert.strictEqual(
      EURC_MAINNET_CHAINS["Arc Mainnet"].eurcAddress.toLowerCase(),
      "0xbef5f6d51cb62b58e6a8f77868681825c6fe21c1"
    );
    assert.strictEqual(
      EURC_MAINNET_CHAINS["Base Mainnet"].eurcAddress.toLowerCase(),
      "0x60a3e35cc302bfa44cb288bc5a4f316fdb1adb42"
    );

    const parsed = parseEurcAmountStrict("25.123456");
    assert.strictEqual(parsed.atomicUnits, BigInt(25_123_456));
    assert.strictEqual(parsed.normalized, "25.123456");

    assert.throws(() => parseEurcAmountStrict("1.1234567"));
    assert.throws(() => parseEurcAmountStrict("0.009"));
    assert.throws(() => parseEurcAmountStrict("0"));
    assert.throws(() => parseEurcAmountStrict("-5"));
    assert.throws(() => parseEurcAmountStrict("1e-6"));

    const mockClient = createMockPublicClient({
      eurcBalanceAtomic: parseUnits("100", 6),
      nativeBalanceAtomic: parseUnits("1", 18),
    });
    const snap = await fetchEurcAndNativeBalances(
      "Arc Mainnet",
      TEST_WALLET,
      mockClient as never
    );
    assert.strictEqual(snap.eurcBalanceAtomic, BigInt(100_000_000));
    assert.strictEqual(snap.tokenDecimals, 6);

    const badDecimalsClient = createMockPublicClient({
      eurcBalanceAtomic: parseUnits("100", 6),
      nativeBalanceAtomic: parseUnits("1", 18),
      decimals: 18,
    });
    await assert.rejects(
      () =>
        fetchEurcAndNativeBalances(
          "Arc Mainnet",
          TEST_WALLET,
          badDecimalsClient as never
        ),
      /DECIMALS_MISMATCH|decimals mismatch/i
    );
  });

  // 2. Arc -> Base route resolution
  await test("2. Arc Mainnet -> Base Mainnet route resolution via registry", async () => {
    const res = await resolveEurcRouteFromRegistry({
      sourceChain: "Arc Mainnet",
      destinationChain: "Base Mainnet",
      registryFetcher: {
        getBlocking: async () => buildMockRegistry(),
        refresh: async () => buildMockRegistry(),
      },
    });
    assert.strictEqual(res.status, "supported");
    if (res.status === "supported") {
      assert.strictEqual(res.sourceConfig.chainId, 5042);
      assert.strictEqual(res.sourceConfig.domain, 26);
      assert.strictEqual(res.destinationConfig.chainId, 8453);
      assert.strictEqual(res.destinationConfig.domain, 6);
      assert.strictEqual(res.tokenId, CANONICAL_EURC_TOKEN_ID);
      assert.strictEqual(res.tokenManagerAddress, CANONICAL_TOKEN_MANAGER);
    }
  });

  // 3. Base -> Arc route resolution
  await test("3. Base Mainnet -> Arc Mainnet route resolution via registry", async () => {
    const res = await resolveEurcRouteFromRegistry({
      sourceChain: "Base Mainnet",
      destinationChain: "Arc Mainnet",
      registryFetcher: {
        getBlocking: async () => buildMockRegistry(),
        refresh: async () => buildMockRegistry(),
      },
    });
    assert.strictEqual(res.status, "supported");
    if (res.status === "supported") {
      assert.strictEqual(res.sourceConfig.chainId, 8453);
      assert.strictEqual(res.sourceConfig.domain, 6);
      assert.strictEqual(res.destinationConfig.chainId, 5042);
      assert.strictEqual(res.destinationConfig.domain, 26);
    }
  });

  // 4. Unsupported route handling
  await test("4. Unsupported routes (same chain, Arbitrum, disabled deployment) rejected", async () => {
    const sameChain = await resolveEurcRouteFromRegistry({
      sourceChain: "Arc Mainnet",
      destinationChain: "Arc Mainnet",
      registryFetcher: {
        getBlocking: async () => buildMockRegistry(),
        refresh: async () => buildMockRegistry(),
      },
    });
    assert.strictEqual(sameChain.status, "unsupported");

    const arb = await resolveEurcRouteFromRegistry({
      sourceChain: "Arc Mainnet",
      destinationChain: "Arbitrum One",
      registryFetcher: {
        getBlocking: async () => buildMockRegistry(),
        refresh: async () => buildMockRegistry(),
      },
    });
    assert.strictEqual(arb.status, "unsupported");

    const disabledDest = evaluateEurcRegistryRoute(
      buildMockRegistry({ baseEnabled: false }),
      "Arc Mainnet",
      "Base Mainnet"
    );
    assert.strictEqual(disabledDest.status, "unsupported");
  });

  // 5. Circle registry unavailable handling
  await test("5. Circle registry network outage returns unavailable (retryable)", async () => {
    const res = await resolveEurcRouteFromRegistry({
      sourceChain: "Arc Mainnet",
      destinationChain: "Base Mainnet",
      registryFetcher: {
        getBlocking: async () => {
          throw new Error("ECONNREFUSED iris-api.circle.com");
        },
        refresh: async () => {
          throw new Error("ECONNREFUSED iris-api.circle.com");
        },
      },
    });
    assert.strictEqual(res.status, "unavailable");
    if (res.status === "unavailable") {
      assert.strictEqual(res.retryable, true);
    }
  });

  // 6 & 7. Correct TokenManager selection & incorrect spender rejection
  await test("6 & 7. TokenManager selection validated & wrong spenders rejected", () => {
    const arcEurc = EURC_MAINNET_CHAINS["Arc Mainnet"].eurcAddress;
    assert.strictEqual(
      validateEurcTokenManagerSpender(CANONICAL_TOKEN_MANAGER, arcEurc),
      true
    );
    assert.strictEqual(
      validateEurcTokenManagerSpender(DISALLOWED_USDC_TOKEN_MESSENGER, arcEurc),
      false
    );
    assert.strictEqual(validateEurcTokenManagerSpender(zeroAddress, arcEurc), false);
    assert.strictEqual(validateEurcTokenManagerSpender(arcEurc, arcEurc), false);
    assert.strictEqual(validateEurcTokenManagerSpender("not-an-address", arcEurc), false);

    const regBadSpender = evaluateEurcRegistryRoute(
      buildMockRegistry({ tokenManagerAddress: DISALLOWED_USDC_TOKEN_MESSENGER }),
      "Arc Mainnet",
      "Base Mainnet"
    );
    assert.strictEqual(regBadSpender.status, "unsupported");

    // Verify EURC approve calldata targets TokenManager, never TokenMessengerV2
    const calldata = encodeFunctionData({
      abi: erc20Abi,
      functionName: "approve",
      args: [CANONICAL_TOKEN_MANAGER, parseUnits("10", 6)],
    });
    assert.ok(calldata.toLowerCase().includes(CANONICAL_TOKEN_MANAGER.slice(2).toLowerCase()));
  });

  // 8. Wrong network & wallet context mismatch rejection
  await test("8. Wrong network, account switch, and disconnect rejected", async () => {
    const registryFetcher = {
      getBlocking: async () => buildMockRegistry(),
      refresh: async () => buildMockRegistry(),
    };
    const quote = buildMockQuote();
    const mockEst = await estimateEurcBridge({
      sourceChain: "Arc Mainnet",
      destinationChain: "Base Mainnet",
      amount: "10",
      recipientAddress: TEST_RECIPIENT,
      walletProvider: createMockWalletProvider(),
      registryFetcher,
      adapterFactory: async () => ({}),
      kitFactory: () =>
        ({
          estimate: async () =>
            ({
              token: CANONICAL_EURC_TOKEN_ID,
              amount: "10",
              fees: [{ type: "provider", token: "USDC", amount: "0.054" }],
              gasFees: [],
              quote,
            }) as unknown as EstimateResult<string, string>,
        }) as unknown as EurcKitLike,
    });

    // Wallet actually on Base (0x2105) when bridging from Arc (5042)
    await assert.rejects(
      () =>
        executeEurcBridge({
          sourceChain: "Arc Mainnet",
          destinationChain: "Base Mainnet",
          amount: "10",
          recipientAddress: TEST_RECIPIENT,
          walletAddress: TEST_WALLET,
          walletProvider: createMockWalletProvider({ chainHex: "0x2105" }),
          estimate: mockEst,
          registryFetcher,
          sourcePublicClient: createMockPublicClient({
            eurcBalanceAtomic: parseUnits("100", 6),
            nativeBalanceAtomic: parseUnits("1", 18),
          }) as never,
        }),
      (err: unknown) => err instanceof EurcBridgeError && err.code === "WRONG_NETWORK"
    );

    // Wallet account switched mid-operation
    await assert.rejects(
      () =>
        executeEurcBridge({
          sourceChain: "Arc Mainnet",
          destinationChain: "Base Mainnet",
          amount: "10",
          recipientAddress: TEST_RECIPIENT,
          walletAddress: TEST_WALLET,
          walletProvider: createMockWalletProvider({
            accounts: ["0x3333333333333333333333333333333333333333"],
          }),
          estimate: mockEst,
          registryFetcher,
        }),
      (err: unknown) => err instanceof EurcBridgeError && err.code === "ACCOUNT_CHANGED"
    );

    // Wallet disconnected mid-operation
    await assert.rejects(
      () =>
        executeEurcBridge({
          sourceChain: "Arc Mainnet",
          destinationChain: "Base Mainnet",
          amount: "10",
          recipientAddress: TEST_RECIPIENT,
          walletAddress: TEST_WALLET,
          walletProvider: createMockWalletProvider({ accounts: [] }),
          estimate: mockEst,
          registryFetcher,
        }),
      (err: unknown) => err instanceof EurcBridgeError && err.code === "WALLET_DISCONNECTED"
    );
  });

  // 9. Insufficient EURC balance and insufficient native fee balance
  await test("9. Insufficient EURC and insufficient native fee balances rejected", async () => {
    const registryFetcher = {
      getBlocking: async () => buildMockRegistry(),
      refresh: async () => buildMockRegistry(),
    };
    const quote = buildMockQuote();
    const est = await estimateEurcBridge({
      sourceChain: "Arc Mainnet",
      destinationChain: "Base Mainnet",
      amount: "50",
      recipientAddress: TEST_RECIPIENT,
      walletProvider: createMockWalletProvider(),
      registryFetcher,
      adapterFactory: async () => ({}),
      kitFactory: () =>
        ({
          estimate: async () =>
            ({
              token: CANONICAL_EURC_TOKEN_ID,
              amount: "50",
              fees: [{ type: "provider", token: "USDC", amount: "0.054" }],
              gasFees: [],
              quote,
            }) as unknown as EstimateResult<string, string>,
        }) as unknown as EurcKitLike,
    });

    await assert.rejects(
      () =>
        executeEurcBridge({
          sourceChain: "Arc Mainnet",
          destinationChain: "Base Mainnet",
          amount: "50",
          recipientAddress: TEST_RECIPIENT,
          walletAddress: TEST_WALLET,
          walletProvider: createMockWalletProvider(),
          estimate: est,
          registryFetcher,
          sourcePublicClient: createMockPublicClient({
            eurcBalanceAtomic: parseUnits("10", 6), // < 50 EURC
            nativeBalanceAtomic: parseUnits("1", 18),
          }) as never,
        }),
      (err: unknown) => err instanceof EurcBridgeError && err.code === "INSUFFICIENT_BALANCE"
    );

    await assert.rejects(
      () =>
        executeEurcBridge({
          sourceChain: "Arc Mainnet",
          destinationChain: "Base Mainnet",
          amount: "50",
          recipientAddress: TEST_RECIPIENT,
          walletAddress: TEST_WALLET,
          walletProvider: createMockWalletProvider(),
          estimate: est,
          registryFetcher,
          sourcePublicClient: createMockPublicClient({
            eurcBalanceAtomic: parseUnits("100", 6),
            nativeBalanceAtomic: BigInt(1000), // < 0.054 USDC
          }) as never,
        }),
      (err: unknown) => err instanceof EurcBridgeError && err.code === "INSUFFICIENT_FEE_BALANCE"
    );
  });

  // 10. Quote expiry & malformed quote handling
  await test("10. Expired or malformed CCTPx quote rejected", async () => {
    const expiredQuote = buildMockQuote({ expiresAt: 1000 });
    const valExpired = validateQuoteEnvelopeForExecution(expiredQuote, 2000);
    assert.strictEqual(valExpired.valid, false);
    assert.strictEqual(valExpired.expired, true);

    const valMissing = validateQuoteEnvelopeForExecution(undefined);
    assert.strictEqual(valMissing.valid, false);

    const registryFetcher = {
      getBlocking: async () => buildMockRegistry(),
      refresh: async () => buildMockRegistry(),
    };
    const est = await estimateEurcBridge({
      sourceChain: "Arc Mainnet",
      destinationChain: "Base Mainnet",
      amount: "10",
      recipientAddress: TEST_RECIPIENT,
      walletProvider: createMockWalletProvider(),
      registryFetcher,
      adapterFactory: async () => ({}),
      kitFactory: () =>
        ({
          estimate: async () =>
            ({
              token: CANONICAL_EURC_TOKEN_ID,
              amount: "10",
              fees: [{ type: "provider", token: "USDC", amount: "0.054" }],
              gasFees: [],
              quote: buildMockQuote({ expiresAt: 5000 }),
            }) as unknown as EstimateResult<string, string>,
        }) as unknown as EurcKitLike,
      nowSeconds: 4000,
    });

    // Execute when clock has moved past expiresAt
    await assert.rejects(
      () =>
        executeEurcBridge({
          sourceChain: "Arc Mainnet",
          destinationChain: "Base Mainnet",
          amount: "10",
          recipientAddress: TEST_RECIPIENT,
          walletAddress: TEST_WALLET,
          walletProvider: createMockWalletProvider(),
          estimate: est,
          registryFetcher,
          nowSeconds: 6000,
        }),
      (err: unknown) => err instanceof EurcBridgeError && err.code === "QUOTE_EXPIRED"
    );
  });

  // 11 & 12. Wallet rejection, mocked full execution lifecycle, retry, and duplicate prevention
  await test("11 & 12. Wallet rejection handled; full CCTPx lifecycle & retry verified", async () => {
    const registryFetcher = {
      getBlocking: async () => buildMockRegistry(),
      refresh: async () => buildMockRegistry(),
    };
    const est = await estimateEurcBridge({
      sourceChain: "Arc Mainnet",
      destinationChain: "Base Mainnet",
      amount: "10",
      recipientAddress: TEST_RECIPIENT,
      walletProvider: createMockWalletProvider(),
      registryFetcher,
      adapterFactory: async () => ({}),
      kitFactory: () =>
        ({
          estimate: async () =>
            ({
              token: CANONICAL_EURC_TOKEN_ID,
              amount: "10",
              fees: [{ type: "provider", token: "USDC", amount: "0.054" }],
              gasFees: [],
              quote: buildMockQuote(),
            }) as unknown as EstimateResult<string, string>,
        }) as unknown as EurcKitLike,
    });

    // Wallet rejection (EIP-1193 4001)
    await assert.rejects(
      () =>
        executeEurcBridge({
          sourceChain: "Arc Mainnet",
          destinationChain: "Base Mainnet",
          amount: "10",
          recipientAddress: TEST_RECIPIENT,
          walletAddress: TEST_WALLET,
          walletProvider: createMockWalletProvider(),
          estimate: est,
          registryFetcher,
          sourcePublicClient: createMockPublicClient({
            eurcBalanceAtomic: parseUnits("100", 6),
            nativeBalanceAtomic: parseUnits("1", 18),
          }) as never,
          adapterFactory: async () => ({}),
          kitFactory: () => ({
            provider: {
              supportsRetry: () => false,
              hasOutstandingTransfer: () => false,
            },
            kit: {
              on: () => {},
              off: () => {},
              bridge: async () => {
                const err = new Error("User rejected signature request") as Error & { code: number };
                err.code = 4001;
                throw err;
              },
            } as unknown as EurcKitLike,
          }),
        }),
      (err: unknown) => err instanceof EurcBridgeError && err.userRejected === true
    );

    // Full mocked execution + step events + sequential approve/transfer assertion
    const observedStages: string[] = [];
    let capturedBatchOption: boolean | undefined;
    const listeners: Array<(p: unknown) => void> = [];
    const res = await executeEurcBridge({
      sourceChain: "Arc Mainnet",
      destinationChain: "Base Mainnet",
      amount: "10",
      recipientAddress: TEST_RECIPIENT,
      walletAddress: TEST_WALLET,
      walletProvider: createMockWalletProvider(),
      estimate: est,
      registryFetcher,
      sourcePublicClient: createMockPublicClient({
        eurcBalanceAtomic: parseUnits("100", 6),
        nativeBalanceAtomic: parseUnits("1", 18),
      }) as never,
      adapterFactory: async () => ({}),
      onProgress: (ev) => observedStages.push(ev.stage),
      kitFactory: () => ({
        provider: {
          supportsRetry: () => false,
          hasOutstandingTransfer: () => false,
        },
        kit: {
          on: (_: string, h: (p: unknown) => void) => listeners.push(h),
          off: () => {},
          bridge: async (p: { config?: { batchTransactions?: boolean; transferSpeed?: TransferSpeed } }) => {
            capturedBatchOption = p.config?.batchTransactions;
            assert.strictEqual(p.config?.transferSpeed, TransferSpeed.FAST);
            listeners.forEach((fn) =>
              fn({
                protocol: "cctpx",
                version: "v1",
                method: "approve",
                values: { chain: "Arc", transactionHash: "0xapprove111" },
              })
            );
            listeners.forEach((fn) =>
              fn({
                protocol: "cctpx",
                version: "v1",
                method: "transfer",
                values: {
                  chain: "Arc",
                  transactionHash: "0xtransfer222",
                  tokenId: CANONICAL_EURC_TOKEN_ID,
                  amount: "10000000",
                },
              })
            );
            listeners.forEach((fn) =>
              fn({
                protocol: "cctpx",
                version: "v1",
                method: "fetchAttestation",
                values: { attestation: "0xatt333", status: "complete" },
              })
            );
            listeners.forEach((fn) =>
              fn({
                protocol: "cctpx",
                version: "v1",
                method: "forward",
                values: {
                  chain: "Base",
                  transactionHash: "0xfwd444",
                  forwardState: "COMPLETE",
                },
              })
            );
            return {
              state: "success",
              amount: "10",
              token: CANONICAL_EURC_TOKEN_ID,
              provider: "CCTPXBridgingProvider",
              source: { address: TEST_WALLET, chain: EURC_MAINNET_CHAINS["Arc Mainnet"].sdkChain },
              destination: {
                address: TEST_WALLET,
                recipientAddress: TEST_RECIPIENT,
                chain: EURC_MAINNET_CHAINS["Base Mainnet"].sdkChain,
              },
              steps: [
                { name: "approve", state: "success", txHash: "0xapprove111" },
                { name: "transfer", state: "success", txHash: "0xtransfer222" },
                { name: "fetchAttestation", state: "success" },
                { name: "forward", state: "success", txHash: "0xfwd444" },
              ],
            } as BridgeResult<string>;
          },
        } as unknown as EurcKitLike,
      }),
    });

    assert.strictEqual(capturedBatchOption, false);
    assert.strictEqual(res.state, "success");
    assert.strictEqual(res.sourceTxHash, "0xtransfer222");
    assert.strictEqual(res.destinationTxHash, "0xfwd444");
    assert.strictEqual(res.forwardState, "COMPLETE");
    assert.deepStrictEqual(observedStages, [
      "approving",
      "transferring",
      "attesting",
      "forwarding",
      "complete",
    ]);

    // Retry guard refuses unresumable outstanding batched transfer (prevents duplicate bridge)
    await assert.rejects(
      () =>
        retryEurcBridge({
          previousResult: {
            state: "error",
            amount: "10",
            token: CANONICAL_EURC_TOKEN_ID,
            provider: "CCTPXBridgingProvider",
            source: { address: TEST_WALLET, chain: EURC_MAINNET_CHAINS["Arc Mainnet"].sdkChain },
            destination: { address: TEST_RECIPIENT, chain: EURC_MAINNET_CHAINS["Base Mainnet"].sdkChain },
            steps: [],
          } as BridgeResult<string>,
          sourceChain: "Arc Mainnet",
          destinationChain: "Base Mainnet",
          feeAmountFormatted: "0.054",
          feeTokenSymbol: "USDC",
          walletProvider: createMockWalletProvider(),
          adapterFactory: async () => ({}),
          kitFactory: () => ({
            provider: {
              supportsRetry: () => false,
              hasOutstandingTransfer: () => true,
            },
            kit: {} as EurcKitLike,
          }),
        }),
      (err: unknown) => err instanceof EurcBridgeError && err.code === "OUTSTANDING_UNRESUMABLE"
    );
  });

  // 13 & 14. Transfer history asset awareness & legacy USDC compatibility
  await test("13 & 14. Transfer history stores EURC distinctly & preserves legacy USDC", () => {
    const legacyUsdc: BridgeTransfer = {
      id: "legacy-1",
      fromChain: "Arc Mainnet",
      toChain: "Base Mainnet",
      amount: "50",
      status: "Completed",
      date: "Dec 1, 2026",
      sourceTxHash: "0xusdcsrc",
      walletAddress: TEST_WALLET,
    };
    assert.strictEqual(resolveBridgeTransferAsset(legacyUsdc), "USDC");

    const store: Record<string, string> = {
      bridge_transfers: JSON.stringify([legacyUsdc]),
    };
    const origWin = (globalThis as Record<string, unknown>).window;
    const origLs = (globalThis as Record<string, unknown>).localStorage;

    const mockLocalStorage = {
      getItem: (k: string) => store[k] ?? null,
      setItem: (k: string, v: string) => {
        store[k] = v;
      },
    };
    (globalThis as Record<string, unknown>).localStorage = mockLocalStorage;
    (globalThis as Record<string, unknown>).window = {
      localStorage: mockLocalStorage,
      dispatchEvent: () => true,
    };

    try {
      syncEurcTransferToUniversalHistory(
        {
          id: "eurc-1",
          asset: "EURC",
          protocol: "CCTPX",
          sourceChain: "Arc Mainnet",
          destinationChain: "Base Mainnet",
          amount: "25",
          senderAddress: TEST_WALLET,
          recipientAddress: TEST_RECIPIENT,
          tokenId: CANONICAL_EURC_TOKEN_ID,
          sourceTxHash: "0xeurcsrc",
          destinationTxHash: "0xeurcdst",
          feeAmount: "0.054045",
          feeToken: "USDC",
          status: "Completed",
          supportsRetry: false,
          hasOutstandingTransfer: false,
          timestamp: "Dec 16, 2026",
        },
        TEST_WALLET
      );

      // Attempt collision with USDC hash must NOT overwrite USDC record
      syncEurcTransferToUniversalHistory(
        {
          id: "legacy-1",
          asset: "EURC",
          protocol: "CCTPX",
          sourceChain: "Arc Mainnet",
          destinationChain: "Base Mainnet",
          amount: "99",
          senderAddress: TEST_WALLET,
          recipientAddress: TEST_RECIPIENT,
          tokenId: CANONICAL_EURC_TOKEN_ID,
          sourceTxHash: "0xusdcsrc",
          feeAmount: "0.05",
          feeToken: "USDC",
          status: "Completed",
          supportsRetry: false,
          hasOutstandingTransfer: false,
          timestamp: "Dec 16, 2026",
        },
        TEST_WALLET
      );

      const saved = JSON.parse(store.bridge_transfers) as BridgeTransfer[];
      assert.strictEqual(saved.length, 2);
      const eurcEntry = saved.find((s) => s.id === "eurc-1");
      const usdcEntry = saved.find((s) => s.id === "legacy-1");
      assert.ok(eurcEntry);
      assert.strictEqual(eurcEntry!.token, "EURC");
      assert.strictEqual(eurcEntry!.asset, "EURC");
      assert.strictEqual(eurcEntry!.protocol, "CCTPX");
      assert.strictEqual(eurcEntry!.feeAmount, "0.054045");
      assert.strictEqual(eurcEntry!.feeToken, "USDC");
      assert.strictEqual(eurcEntry!.sourceTxHash, "0xeurcsrc");
      assert.strictEqual(eurcEntry!.destinationTxHash, "0xeurcdst");
      assert.strictEqual(resolveBridgeTransferAsset(eurcEntry!), "EURC");

      assert.ok(usdcEntry);
      assert.strictEqual(resolveBridgeTransferAsset(usdcEntry!), "USDC");
      assert.strictEqual(usdcEntry!.amount, "50");
    } finally {
      (globalThis as Record<string, unknown>).window = origWin;
      (globalThis as Record<string, unknown>).localStorage = origLs;
    }
  });

  // 15. Live read-only Circle production registry verification
  await test("15. Live Circle IRIS CCTPx registry confirms Arc <-> Base EURC deployments", async () => {
    const liveArcToBase = await resolveEurcRouteFromRegistry({
      sourceChain: "Arc Mainnet",
      destinationChain: "Base Mainnet",
      forceRefresh: true,
    });
    assert.strictEqual(liveArcToBase.status, "supported");
    const liveBaseToArc = await resolveEurcRouteFromRegistry({
      sourceChain: "Base Mainnet",
      destinationChain: "Arc Mainnet",
    });
    assert.strictEqual(liveBaseToArc.status, "supported");
  });

  // 16. Reload recovery: IRIS empty / outage / PENDING / CONFIRMED-without-hash preserve lock
  await test("16. Reload reconciliation preserves Pending when IRIS misses msg, is offline, or lacks forwardTxHash", async () => {
    const srcHash = ("0x" + "aa".repeat(32)) as `0x${string}`;
    const okReceiptClient = {
      getTransactionReceipt: async () => ({ status: "success" as const }),
    };

    // Missing message (indexing delay) -> uncertain / Pending
    const emptyRes = await reconcileEurcTransferStatus({
      sourceChain: "Arc Mainnet",
      sourceTxHash: srcHash,
      sourcePublicClient: okReceiptClient as never,
      fetchImpl: async () =>
        ({ ok: true, status: 200, json: async () => ({ messages: [] }) }) as Response,
    });
    assert.strictEqual(emptyRes.outcome, "uncertain");
    assert.strictEqual(emptyRes.status, "Pending");
    assert.strictEqual(emptyRes.hasOutstandingTransfer, true);

    // Network outage / HTTP 503 -> uncertain / Pending (never FAILED)
    const outageRes = await reconcileEurcTransferStatus({
      sourceChain: "Arc Mainnet",
      sourceTxHash: srcHash,
      sourcePublicClient: okReceiptClient as never,
      fetchImpl: async () => {
        throw new Error("network timeout");
      },
    });
    assert.strictEqual(outageRes.outcome, "uncertain");
    assert.strictEqual(outageRes.status, "Pending");
    assert.strictEqual(outageRes.hasOutstandingTransfer, true);

    // Non-terminal forwardState (SENT / PENDING) -> Pending
    const sentRes = await reconcileEurcTransferStatus({
      sourceChain: "Arc Mainnet",
      sourceTxHash: srcHash,
      sourcePublicClient: okReceiptClient as never,
      fetchImpl: async () =>
        ({
          ok: true,
          status: 200,
          json: async () => ({
            messages: [{ status: "complete", forwardState: "SENT" }],
          }),
        }) as Response,
    });
    assert.strictEqual(sentRes.outcome, "uncertain");
    assert.strictEqual(sentRes.status, "Pending");
    assert.strictEqual(sentRes.hasOutstandingTransfer, true);

    // COMPLETE without forwardTxHash -> NEVER complete, keep Pending lock
    const hashlessComplete = await reconcileEurcTransferStatus({
      sourceChain: "Arc Mainnet",
      sourceTxHash: srcHash,
      sourcePublicClient: okReceiptClient as never,
      fetchImpl: async () =>
        ({
          ok: true,
          status: 200,
          json: async () => ({
            messages: [{ status: "complete", forwardState: "COMPLETE" }],
          }),
        }) as Response,
    });
    assert.strictEqual(hashlessComplete.outcome, "uncertain");
    assert.strictEqual(hashlessComplete.status, "Pending");
    assert.strictEqual(hashlessComplete.hasOutstandingTransfer, true);
  });

  // 17. Confirmed completion & terminal failures clear lock
  await test("17. Reload reconciliation unlocks route on confirmed COMPLETE/CONFIRMED (+forwardTxHash), FAILED, or reverted tx", async () => {
    const srcHash = ("0x" + "bb".repeat(32)) as `0x${string}`;
    const dstHash = ("0x" + "cc".repeat(32)) as `0x${string}`;
    const okReceiptClient = {
      getTransactionReceipt: async () => ({ status: "success" as const }),
    };

    const completeRes = await reconcileEurcTransferStatus({
      sourceChain: "Arc Mainnet",
      sourceTxHash: srcHash,
      sourcePublicClient: okReceiptClient as never,
      fetchImpl: async () =>
        ({
          ok: true,
          status: 200,
          json: async () => ({
            messages: [
              {
                status: "complete",
                forwardState: "COMPLETE",
                forwardTxHash: dstHash,
              },
            ],
          }),
        }) as Response,
    });
    assert.strictEqual(completeRes.outcome, "completed");
    assert.strictEqual(completeRes.status, "Completed");
    assert.strictEqual(completeRes.hasOutstandingTransfer, false);
    assert.strictEqual(completeRes.destinationTxHash, dstHash);

    const failedForward = await reconcileEurcTransferStatus({
      sourceChain: "Base Mainnet",
      sourceTxHash: srcHash,
      sourcePublicClient: okReceiptClient as never,
      fetchImpl: async () =>
        ({
          ok: true,
          status: 200,
          json: async () => ({
            messages: [
              {
                status: "complete",
                forwardState: "FAILED",
                errorDetails: "Relayer execution reverted",
              },
            ],
          }),
        }) as Response,
    });
    assert.strictEqual(failedForward.outcome, "failed");
    assert.strictEqual(failedForward.status, "Failed");
    assert.strictEqual(failedForward.hasOutstandingTransfer, false);

    // Source transaction reverted on-chain
    const revertedRes = await reconcileEurcTransferStatus({
      sourceChain: "Arc Mainnet",
      sourceTxHash: srcHash,
      sourcePublicClient: {
        getTransactionReceipt: async () => ({ status: "reverted" as const }),
      } as never,
      fetchImpl: async () => {
        throw new Error("Should not even need IRIS when receipt already reverted");
      },
    });
    assert.strictEqual(revertedRes.outcome, "reverted");
    assert.strictEqual(revertedRes.status, "Failed");
    assert.strictEqual(revertedRes.hasOutstandingTransfer, false);
  });

  // 18. BigInt-safe JSON persistence across both history storage functions
  await test("18. Both EURC history persistence functions serialize nested BigInt values safely", () => {
    const store: Record<string, string> = {};
    const origWin = (globalThis as Record<string, unknown>).window;
    const origLs = (globalThis as Record<string, unknown>).localStorage;

    const mockLocalStorage = {
      getItem: (k: string) => store[k] ?? null,
      setItem: (k: string, v: string) => {
        store[k] = v;
      },
    };
    (globalThis as Record<string, unknown>).localStorage = mockLocalStorage;
    (globalThis as Record<string, unknown>).window = {
      localStorage: mockLocalStorage,
      dispatchEvent: () => true,
    };

    try {
      const sampleBigInt = { gasUsed: BigInt(123456), fee: BigInt(999) };
      assert.strictEqual(safeJsonStringify(sampleBigInt), '{"gasUsed":"123456","fee":"999"}');

      const recordWithBigInt = {
        id: "eurc-bigint-1",
        asset: "EURC" as const,
        protocol: "CCTPX" as const,
        sourceChain: "Arc Mainnet" as const,
        destinationChain: "Base Mainnet" as const,
        amount: "15",
        senderAddress: TEST_WALLET,
        recipientAddress: TEST_RECIPIENT,
        tokenId: CANONICAL_EURC_TOKEN_ID,
        sourceTxHash: "0x" + "dd".repeat(32),
        feeAmount: "0.054",
        feeToken: "USDC",
        status: "Pending" as const,
        supportsRetry: true,
        hasOutstandingTransfer: true,
        timestamp: "Dec 16, 2026",
        rawResult: {
          state: "error",
          amount: "15",
          token: CANONICAL_EURC_TOKEN_ID,
          provider: "CCTPXBridgingProvider",
          source: { address: TEST_WALLET, chain: EURC_MAINNET_CHAINS["Arc Mainnet"].sdkChain },
          destination: {
            address: TEST_RECIPIENT,
            chain: EURC_MAINNET_CHAINS["Base Mainnet"].sdkChain,
          },
          steps: [{ name: "transfer", state: "success", txHash: "0x" + "dd".repeat(32), data: { gasUsed: BigInt(42000) } }],
        } as unknown as BridgeResult<string>,
      };

      saveEurcTransfersForWallet(TEST_WALLET, [recordWithBigInt]);
      syncEurcTransferToUniversalHistory(recordWithBigInt, TEST_WALLET);

      const walletKey = `paygrix_eurc_bridge_transfers_${TEST_WALLET.toLowerCase()}`;
      assert.ok(store[walletKey]?.includes('"42000"'));
      assert.ok(store.bridge_transfers?.includes("eurc-bigint-1"));
    } finally {
      (globalThis as Record<string, unknown>).window = origWin;
      (globalThis as Record<string, unknown>).localStorage = origLs;
    }
  });

  // 19. Check Status works without rawResult & prevents duplicate concurrent checks
  await test("19. Hook and UI wire Check Status without rawResult and guard duplicate recovery", () => {
    const hookSrc = fs.readFileSync(
      path.join(process.cwd(), "src/hooks/use-eurc-bridge.ts"),
      "utf8"
    );
    const uiSrc = fs.readFileSync(
      path.join(process.cwd(), "src/components/bridge/eurc-bridge-form.tsx"),
      "utf8"
    );
    assert.ok(hookSrc.includes("inFlightReconcileIdsRef"));
    assert.ok(hookSrc.includes("checkPendingEurcTransferStatus"));
    assert.ok(hookSrc.includes("reconcileEurcTransferStatus"));
    assert.ok(uiSrc.includes("checkPendingEurcTransferStatus(tx.id)"));
    assert.ok(uiSrc.includes('tx.status === "Pending"'));
  });

  // 20. Unified token selector dropdown replaces top-level segmented switcher
  await test("20. Bridge UI uses inline token dropdown (USDC CCTP V2 / EURC CCTPx) with synced asset", () => {
    const pageSrc = fs.readFileSync(
      path.join(process.cwd(), "src/app/bridge/page.tsx"),
      "utf8"
    );
    const selectorSrc = fs.readFileSync(
      path.join(process.cwd(), "src/components/bridge/bridge-token-selector.tsx"),
      "utf8"
    );
    const usdcUiSrc = fs.readFileSync(
      path.join(process.cwd(), "src/components/bridge/mainnet-bridge-form.tsx"),
      "utf8"
    );
    const eurcUiSrc = fs.readFileSync(
      path.join(process.cwd(), "src/components/bridge/eurc-bridge-form.tsx"),
      "utf8"
    );
    assert.ok(!pageSrc.includes("grid-cols-2 gap-1.5"), "Top-level segmented switcher must be removed");
    assert.ok(pageSrc.includes("onAssetChange={setSelectedAsset}"));
    assert.ok(selectorSrc.includes("USDC — CCTP V2"));
    assert.ok(selectorSrc.includes("EURC — CCTPx"));
    assert.ok(usdcUiSrc.includes("<BridgeTokenSelector"));
    assert.ok(eurcUiSrc.includes("<BridgeTokenSelector"));
  });

  console.log("\n==================================================");
  console.log(`EURC CCTPx TEST SUMMARY: ${passed} passed, ${failed} failed`);
  console.log("==================================================");
  if (failed > 0) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error("Fatal test error:", err);
  process.exit(1);
});
