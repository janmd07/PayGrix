import {
  createCCTPXTokenRegistryFetcher,
  type CCTPXToken,
  type CCTPXTokenDeployment,
  type CCTPXTokenId,
  type CCTPXTokenRegistryFetcher,
  type CCTPXTokenRegistryResponse,
} from "@circle-fin/provider-cctpx";
import { isAddress, zeroAddress } from "viem";
import {
  CIRCLE_IRIS_CCTPX_BASE_URL,
  DISALLOWED_USDC_TOKEN_MESSENGER,
  EURC_ASSET_DECIMALS,
  EURC_ASSET_SYMBOL,
  EURC_MAINNET_CHAINS,
  isEurcSupportedChainKey,
  type EurcChainConfig,
  type EurcChainKey,
} from "./config";

export type EurcRouteResolution =
  | {
      status: "supported";
      tokenId: CCTPXTokenId;
      symbol: typeof EURC_ASSET_SYMBOL;
      decimals: typeof EURC_ASSET_DECIMALS;
      sourceConfig: EurcChainConfig;
      destinationConfig: EurcChainConfig;
      sourceDeployment: CCTPXTokenDeployment;
      destinationDeployment: CCTPXTokenDeployment;
      tokenManagerAddress: `0x${string}`;
      cctsServiceAddress: `0x${string}`;
    }
  | {
      status: "unsupported";
      reason: string;
    }
  | {
      status: "unavailable";
      reason: string;
      retryable: true;
    };

let sharedMainnetRegistryFetcher: CCTPXTokenRegistryFetcher | null = null;

function getSharedMainnetRegistryFetcher(): CCTPXTokenRegistryFetcher {
  if (!sharedMainnetRegistryFetcher) {
    sharedMainnetRegistryFetcher = createCCTPXTokenRegistryFetcher({
      baseUrl: CIRCLE_IRIS_CCTPX_BASE_URL,
    });
  }
  return sharedMainnetRegistryFetcher;
}

/**
 * Validates a CCTPx TokenManager spender resolved from Circle's registry.
 * Rejects empty, zero, malformed, token-self, and legacy USDC TokenMessengerV2 spenders.
 */
export function validateEurcTokenManagerSpender(
  spender: string | undefined | null,
  sourceTokenAddress: string
): spender is `0x${string}` {
  if (!spender || !isAddress(spender)) {
    return false;
  }
  const lower = spender.toLowerCase();
  if (lower === zeroAddress) {
    return false;
  }
  if (lower === DISALLOWED_USDC_TOKEN_MESSENGER.toLowerCase()) {
    return false;
  }
  if (lower === sourceTokenAddress.toLowerCase()) {
    return false;
  }
  return true;
}

/**
 * Extracts and validates the canonical EURC entry and Arc/Base deployments
 * from a decoded Circle IRIS CCTPx token registry snapshot.
 */
export function evaluateEurcRegistryRoute(
  registry: CCTPXTokenRegistryResponse,
  sourceChain: string,
  destinationChain: string
): EurcRouteResolution {
  if (!isEurcSupportedChainKey(sourceChain)) {
    return {
      status: "unsupported",
      reason: `EURC bridging is not enabled from ${sourceChain}. Supported networks: Arc Mainnet and Base Mainnet.`,
    };
  }
  if (!isEurcSupportedChainKey(destinationChain)) {
    return {
      status: "unsupported",
      reason: `EURC bridging is not enabled to ${destinationChain}. Supported networks: Arc Mainnet and Base Mainnet.`,
    };
  }
  if (sourceChain === destinationChain) {
    return {
      status: "unsupported",
      reason: "Source and destination networks cannot be the same.",
    };
  }

  const sourceConfig = EURC_MAINNET_CHAINS[sourceChain];
  const destinationConfig = EURC_MAINNET_CHAINS[destinationChain];

  const sourceService = sourceConfig.sdkChain.cctpx?.serviceAddress;
  const destService = destinationConfig.sdkChain.cctpx?.serviceAddress;
  if (!sourceService || !isAddress(sourceService) || !destService || !isAddress(destService)) {
    return {
      status: "unsupported",
      reason: "Circle CCTPx CrossChainTokenService is not configured for this route.",
    };
  }

  const eurcEntry: CCTPXToken | undefined = registry.tokens.find(
    (token) =>
      token.symbol === EURC_ASSET_SYMBOL &&
      token.deployments.some(
        (d) =>
          d.domainId === sourceConfig.domain &&
          d.tokenAddress.toLowerCase() === sourceConfig.eurcAddress.toLowerCase()
      )
  );

  if (!eurcEntry) {
    return {
      status: "unsupported",
      reason: `Circle's production CCTPx registry does not list an active ${EURC_ASSET_SYMBOL} token matching ${sourceConfig.name}.`,
    };
  }

  if (eurcEntry.decimals !== EURC_ASSET_DECIMALS) {
    return {
      status: "unsupported",
      reason: `Unexpected EURC registry decimals (${eurcEntry.decimals}); expected ${EURC_ASSET_DECIMALS}.`,
    };
  }

  const sourceDeployment = eurcEntry.deployments.find(
    (d) => d.domainId === sourceConfig.domain
  );
  const destinationDeployment = eurcEntry.deployments.find(
    (d) => d.domainId === destinationConfig.domain
  );

  if (!sourceDeployment || sourceDeployment.enabled === false) {
    return {
      status: "unsupported",
      reason: `EURC CCTPx deployment on ${sourceConfig.name} (domain ${sourceConfig.domain}) is not enabled in Circle's registry.`,
    };
  }
  if (!destinationDeployment || destinationDeployment.enabled === false) {
    return {
      status: "unsupported",
      reason: `EURC CCTPx deployment on ${destinationConfig.name} (domain ${destinationConfig.domain}) is not enabled in Circle's registry.`,
    };
  }

  if (sourceDeployment.tokenAddress.toLowerCase() !== sourceConfig.eurcAddress.toLowerCase()) {
    return {
      status: "unsupported",
      reason: `Registry EURC token mismatch on ${sourceConfig.name}: ${sourceDeployment.tokenAddress}.`,
    };
  }
  if (destinationDeployment.tokenAddress.toLowerCase() !== destinationConfig.eurcAddress.toLowerCase()) {
    return {
      status: "unsupported",
      reason: `Registry EURC token mismatch on ${destinationConfig.name}: ${destinationDeployment.tokenAddress}.`,
    };
  }

  if (!validateEurcTokenManagerSpender(sourceDeployment.tokenManagerAddress, sourceConfig.eurcAddress)) {
    return {
      status: "unsupported",
      reason: `Invalid EURC TokenManager spender returned by registry for ${sourceConfig.name}.`,
    };
  }

  return {
    status: "supported",
    tokenId: eurcEntry.tokenId,
    symbol: EURC_ASSET_SYMBOL,
    decimals: EURC_ASSET_DECIMALS,
    sourceConfig,
    destinationConfig,
    sourceDeployment,
    destinationDeployment,
    tokenManagerAddress: sourceDeployment.tokenManagerAddress,
    cctsServiceAddress: sourceService as `0x${string}`,
  };
}

export interface ResolveEurcRouteOptions {
  sourceChain: EurcChainKey | string;
  destinationChain: EurcChainKey | string;
  registryFetcher?: Pick<CCTPXTokenRegistryFetcher, "getBlocking" | "refresh">;
  forceRefresh?: boolean;
}

/**
 * Dynamically resolves EURC CCTPx tokenId, TokenManager spender, and route availability
 * against Circle's live production IRIS CCTPx token registry.
 * Distinguishes registry reachability failures (`unavailable`) from definitive unsupported routes (`unsupported`).
 */
export async function resolveEurcRouteFromRegistry(
  options: ResolveEurcRouteOptions
): Promise<EurcRouteResolution> {
  const { sourceChain, destinationChain, registryFetcher, forceRefresh = false } = options;

  if (!isEurcSupportedChainKey(sourceChain) || !isEurcSupportedChainKey(destinationChain) || sourceChain === destinationChain) {
    return evaluateEurcRegistryRoute({ tokens: [] }, sourceChain, destinationChain);
  }

  const fetcher = registryFetcher ?? getSharedMainnetRegistryFetcher();

  try {
    const registry = forceRefresh ? await fetcher.refresh() : await fetcher.getBlocking();
    return evaluateEurcRegistryRoute(registry, sourceChain, destinationChain);
  } catch (err: unknown) {
    const detail = err instanceof Error ? err.message : String(err);
    return {
      status: "unavailable",
      retryable: true,
      reason: `Unable to reach Circle's production CCTPx token registry (${detail}). Please retry.`,
    };
  }
}
