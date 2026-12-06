import { NextResponse } from "next/server";
import { encodeFunctionData, parseAbi } from "viem";
import { SWAP_CHAINS } from "@/config/swap-config";
import { baseMainnetPublicClient } from "@/lib/base-client";
import { buildArcMainnetV4Swap } from "@/lib/arc-mainnet-build";

// Base Mainnet Configuration
const BASE_MAINNET_USDC_ADDRESS = SWAP_CHAINS.BaseMainnet.tokens.USDC.address.toLowerCase();
const BASE_MAINNET_EURC_ADDRESS = SWAP_CHAINS.BaseMainnet.tokens.EURC.address.toLowerCase();
const BASE_MAINNET_CHAIN = "Base_Mainnet";
const BASE_MAINNET_ROUTER_ADDRESS = SWAP_CHAINS.BaseMainnet.routerAddress; // SwapRouter02
const BASE_MAINNET_QUOTER_ADDRESS = SWAP_CHAINS.BaseMainnet.quoterAddress!;
const BASE_MAINNET_POOL_FEE = SWAP_CHAINS.BaseMainnet.feeTier || 500;

// Arc Mainnet Configuration
const ARC_MAINNET_CHAIN = "Arc_Mainnet";

const baseQuoterAbi = parseAbi([
  "function quoteExactInputSingle((address tokenIn, address tokenOut, uint256 amountIn, uint24 fee, uint160 sqrtPriceLimitX96)) external returns (uint256 amountOut, uint160 sqrtPriceX96After, uint32 initializedTicksCrossed, uint256 gasEstimate)",
  "function quoteExactInput(bytes path, uint256 amountIn) external returns (uint256 amountOut, uint160[] sqrtPriceX96AfterList, uint32[] initializedTicksCrossedList, uint256 gasEstimate)",
]);

const baseSwapRouterAbi = parseAbi([
  "function exactInputSingle((address tokenIn, address tokenOut, uint24 fee, address recipient, uint256 amountIn, uint256 amountOutMinimum, uint160 sqrtPriceLimitX96)) external payable returns (uint256 amountOut)",
  "function exactInput((bytes path, address recipient, uint256 amountIn, uint256 amountOutMinimum)) external payable returns (uint256 amountOut)",
  "function unwrapWETH9(uint256 amountMinimum, address recipient) external payable",
  "function multicall(bytes[] data) external payable returns (bytes[] results)",
]);

function isValidEvmAddress(address: string): boolean {
  return /^0x[a-fA-F0-9]{40}$/.test(address);
}

export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });
  }

  const tokenInAddress = (body.tokenInAddress as string) || "";
  const tokenInChain = (body.tokenInChain as string) || "";
  const tokenOutAddress = (body.tokenOutAddress as string) || "";
  const tokenOutChain = (body.tokenOutChain as string) || tokenInChain;
  const fromAddress = (body.fromAddress as string) || "";
  const toAddress = (body.toAddress as string) || "";
  const amount = (body.amount as string) || "";
  const slippageBps = body.slippageBps !== undefined ? Number(body.slippageBps) : 100;

  // Server-side validation
  const tokenInLower = tokenInAddress.toLowerCase();
  const tokenOutLower = tokenOutAddress.toLowerCase();

  if (tokenInLower === tokenOutLower) {
    return NextResponse.json(
      { error: "Input and output tokens must be different." },
      { status: 400 }
    );
  }

  if (!amount || parseFloat(amount) <= 0 || isNaN(parseFloat(amount))) {
    return NextResponse.json(
      { error: "Invalid amount. Must be a positive value." },
      { status: 400 }
    );
  }

  if (!isValidEvmAddress(fromAddress) || !isValidEvmAddress(toAddress)) {
    return NextResponse.json(
      { error: "Invalid sender or recipient EVM address." },
      { status: 400 }
    );
  }

  // ROUTE 1: ARC MAINNET (Uniswap V4 Universal Router)
  if (tokenInChain === ARC_MAINNET_CHAIN && tokenOutChain === ARC_MAINNET_CHAIN) {
    try {
      const buildResult = await buildArcMainnetV4Swap({
        tokenInAddress,
        tokenOutAddress,
        tokenInChain,
        tokenOutChain,
        fromAddress,
        toAddress,
        amount,
        slippageBps,
      });

      return NextResponse.json(buildResult);
    } catch (err) {
      console.error("Error building on-chain swap transaction for Arc Mainnet Uniswap V4:", err);
      const errMsg = err instanceof Error ? err.message : "Failed to build transaction on Arc Mainnet.";
      return NextResponse.json({ error: errMsg }, { status: 400 });
    }
  }

  // ROUTE 2: BASE MAINNET (Uniswap v3 SwapRouter02)
  if (tokenInChain === BASE_MAINNET_CHAIN && tokenOutChain === BASE_MAINNET_CHAIN) {
    const isUsdcEurc =
      (tokenInLower === BASE_MAINNET_USDC_ADDRESS && tokenOutLower === BASE_MAINNET_EURC_ADDRESS) ||
      (tokenInLower === BASE_MAINNET_EURC_ADDRESS && tokenOutLower === BASE_MAINNET_USDC_ADDRESS);

    if (!isUsdcEurc) {
      return NextResponse.json(
        { error: "Unsupported token pair on Base Mainnet. Only USDC and EURC are supported." },
        { status: 400 }
      );
    }

    try {
      const rawAmountIn = BigInt(amount);

      const quoteParams = {
        tokenIn: tokenInAddress as `0x${string}`,
        tokenOut: tokenOutAddress as `0x${string}`,
        amountIn: rawAmountIn,
        fee: BASE_MAINNET_POOL_FEE,
        sqrtPriceLimitX96: BigInt(0),
      };

      const result = await baseMainnetPublicClient.simulateContract({
        address: BASE_MAINNET_QUOTER_ADDRESS,
        abi: baseQuoterAbi,
        functionName: "quoteExactInputSingle",
        args: [quoteParams],
      });

      const estOut = result.result[0];
      const minOut = (estOut * BigInt(10000 - slippageBps)) / BigInt(10000);
      const deadline = BigInt(Math.floor(Date.now() / 1000) + 1200);

      const swapData = encodeFunctionData({
        abi: baseSwapRouterAbi,
        functionName: "exactInputSingle",
        args: [
          {
            tokenIn: tokenInAddress as `0x${string}`,
            tokenOut: tokenOutAddress as `0x${string}`,
            fee: BASE_MAINNET_POOL_FEE,
            recipient: toAddress as `0x${string}`,
            amountIn: rawAmountIn,
            amountOutMinimum: minOut,
            sqrtPriceLimitX96: BigInt(0),
          },
        ],
      });

      return NextResponse.json({
        transaction: {
          routerAddress: BASE_MAINNET_ROUTER_ADDRESS,
          to: BASE_MAINNET_ROUTER_ADDRESS,
          data: swapData,
          value: "0x0",
          chainId: 8453,
          executionParams: {
            instructions: [
              {
                target: BASE_MAINNET_ROUTER_ADDRESS,
                data: swapData,
                value: "0",
                tokenIn: tokenInAddress,
                amountToApprove: amount,
                tokenOut: tokenOutAddress,
                minTokenOut: minOut.toString(),
              },
            ],
            tokens: [
              {
                token: tokenInAddress,
                beneficiary: toAddress,
              },
            ],
            execId: "1",
            deadline: deadline.toString(),
            metadata: "0x",
          },
          signature: "0x",
        },
        amount: amount,
        estimatedAmount: estOut.toString(),
      });
    } catch (err) {
      console.error("Error building on-chain swap transaction for Base Mainnet SwapRouter02:", err);
      return NextResponse.json(
        { error: "Failed to build transaction for selected pair and amount on Base Mainnet." },
        { status: 404 }
      );
    }
  }

  return NextResponse.json(
    { error: "Unsupported chain. Supported chains are Arc_Mainnet and Base_Mainnet." },
    { status: 400 }
  );
}

