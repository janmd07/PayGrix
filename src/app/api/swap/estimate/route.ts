import { NextResponse } from "next/server";
import { parseAbi } from "viem";
import { SWAP_CHAINS } from "@/config/swap-config";
import { baseMainnetPublicClient } from "@/lib/base-client";
import { getArcMainnetV4Quote } from "@/lib/arc-mainnet-quote";

// Base Mainnet Configuration
const BASE_MAINNET_USDC_ADDRESS = SWAP_CHAINS.BaseMainnet.tokens.USDC.address.toLowerCase();
const BASE_MAINNET_EURC_ADDRESS = SWAP_CHAINS.BaseMainnet.tokens.EURC.address.toLowerCase();
const BASE_MAINNET_CHAIN = "Base_Mainnet";
const BASE_MAINNET_QUOTER_ADDRESS = SWAP_CHAINS.BaseMainnet.quoterAddress!;
const BASE_MAINNET_POOL_FEE = SWAP_CHAINS.BaseMainnet.feeTier || 500;

const baseQuoterAbi = parseAbi([
  "function quoteExactInputSingle((address tokenIn, address tokenOut, uint256 amountIn, uint24 fee, uint160 sqrtPriceLimitX96)) external returns (uint256 amountOut, uint160 sqrtPriceX96After, uint32 initializedTicksCrossed, uint256 gasEstimate)",
  "function quoteExactInput(bytes path, uint256 amountIn) external returns (uint256 amountOut, uint160[] sqrtPriceX96AfterList, uint32[] initializedTicksCrossedList, uint256 gasEstimate)",
]);

function isValidEvmAddress(address: string): boolean {
  return /^0x[a-fA-F0-9]{40}$/.test(address);
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const tokenInAddress = searchParams.get("tokenInAddress") || "";
  const tokenInChain = searchParams.get("tokenInChain") || "";
  const tokenOutAddress = searchParams.get("tokenOutAddress") || "";
  const tokenOutChain = searchParams.get("tokenOutChain") || tokenInChain;
  const fromAddress = searchParams.get("fromAddress") || "";
  const toAddress = searchParams.get("toAddress") || "";
  const amount = searchParams.get("amount") || "";
  const slippageBps = searchParams.get("slippageBps") || "100";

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

  // ROUTE 1: ARC MAINNET (Uniswap V4 Quoter - Read-Only Simulation)
  if (tokenInChain === "Arc_Mainnet" && tokenOutChain === "Arc_Mainnet") {
    try {
      const rawAmountIn = BigInt(amount);
      const slipBps = parseInt(slippageBps, 10) || 100;

      const quoteResult = await getArcMainnetV4Quote({
        tokenInAddress,
        tokenOutAddress,
        amountIn: rawAmountIn,
        slippageBps: slipBps,
      });

      return NextResponse.json({
        quote: {
          estimatedAmount: quoteResult.amountOut.toString(),
          minAmount: quoteResult.minAmountOut.toString(),
          gasEstimate: quoteResult.gasEstimate.toString(),
          executionPrice: quoteResult.executionPrice,
          route: quoteResult.route,
        },
        fees: [
          {
            token: "USDC",
            amount: "0.00",
            type: "swap",
          },
        ],
      });
    } catch (err) {
      console.error("Error fetching on-chain DEX quote from Uniswap V4 Quoter on Arc Mainnet:", err);
      const message = err instanceof Error ? err.message : "Failed to fetch Arc Mainnet quote.";
      return NextResponse.json(
        { error: message },
        { status: 404 }
      );
    }
  }

  // ROUTE 2: BASE MAINNET (Uniswap v3 QuoterV2 - USDC <-> EURC)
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
      const res = await baseMainnetPublicClient.simulateContract({
        address: BASE_MAINNET_QUOTER_ADDRESS,
        abi: baseQuoterAbi,
        functionName: "quoteExactInputSingle",
        args: [
          {
            tokenIn: tokenInAddress as `0x${string}`,
            tokenOut: tokenOutAddress as `0x${string}`,
            amountIn: rawAmountIn,
            fee: BASE_MAINNET_POOL_FEE,
            sqrtPriceLimitX96: BigInt(0),
          },
        ],
      });

      const estOut = res.result[0];
      const slipBps = BigInt(slippageBps);
      const minOut = (estOut * (BigInt(10000) - slipBps)) / BigInt(10000);

      return NextResponse.json({
        quote: {
          estimatedAmount: estOut.toString(),
          minAmount: minOut.toString(),
        },
        fees: [
          {
            token: "USDC",
            amount: "0.00",
            type: "swap",
          },
        ],
      });
    } catch (err) {
      console.error("Error fetching on-chain DEX quote from Uniswap v3 QuoterV2 on Base Mainnet:", err);
      return NextResponse.json(
        { error: "No route or insufficient liquidity for USDC/EURC on Base Mainnet." },
        { status: 404 }
      );
    }
  }

  return NextResponse.json(
    { error: "Unsupported chain. Supported chains are Arc_Mainnet and Base_Mainnet." },
    { status: 400 }
  );
}

