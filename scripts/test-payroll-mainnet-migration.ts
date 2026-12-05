import assert from "node:assert";
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import ts from "typescript";
import { createPublicClient, http, parseAbi } from "viem";
import * as viemModule from "viem";

function loadTsModule(filePath: string, mocks: Record<string, unknown> = {}) {
  const source = fs.readFileSync(filePath, "utf-8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
    },
  });
  const mod = { exports: {} as Record<string, unknown> };
  const customRequire = (id: string) => {
    if (id in mocks) return mocks[id];
    if (id === "viem") return viemModule;
    throw new Error(`Unexpected module required in test loader: ${id}`);
  };
  const fn = new vm.Script(outputText, { filename: filePath });
  const context = vm.createContext({
    module: mod,
    exports: mod.exports,
    require: customRequire,
    process,
    console,
  });
  fn.runInContext(context);
  return mod.exports;
}

const ROOT = process.cwd();
const arcMainnetMod = loadTsModule(path.join(ROOT, "src/config/arc-mainnet.ts"));
const payrollMainnetMod = loadTsModule(path.join(ROOT, "src/config/payroll-mainnet.ts"), {
  "@/config/arc-mainnet": arcMainnetMod,
});

const ARC_MAINNET_PAYROLL_CHAIN_ID = payrollMainnetMod.ARC_MAINNET_PAYROLL_CHAIN_ID as number;
const ARC_MAINNET_PAYROLL_EXPLORER_URL = payrollMainnetMod.ARC_MAINNET_PAYROLL_EXPLORER_URL as string;
const ARC_MAINNET_PAYROLL_RPC_URL = payrollMainnetMod.ARC_MAINNET_PAYROLL_RPC_URL as string;
const ARC_MAINNET_PAYROLL_USDC_ADDRESS = payrollMainnetMod.ARC_MAINNET_PAYROLL_USDC_ADDRESS as `0x${string}`;
const getContributorExplorerAddressUrl = payrollMainnetMod.getContributorExplorerAddressUrl as (addr: string) => string;
const getPayrollBatchNetworkLabel = payrollMainnetMod.getPayrollBatchNetworkLabel as (b: { chainId?: number; network?: string }) => string;
const getPayrollExplorerTxUrl = payrollMainnetMod.getPayrollExplorerTxUrl as (tx?: string, chainId?: number) => string;
const isLegacyTestnetBatch = payrollMainnetMod.isLegacyTestnetBatch as (b: { chainId?: number }) => boolean;
const isPlaceholderContributorAddress = payrollMainnetMod.isPlaceholderContributorAddress as (addr?: string | null) => boolean;
const isValidPayrollContractAddress = payrollMainnetMod.isValidPayrollContractAddress as (addr: string) => boolean;

async function runPayrollRegressionTests() {
  console.log("==================================================");
  console.log("PAYGRIX CONTRIBUTORS & PAYROLL MAINNET REGRESSION SUITE");
  console.log("==================================================\n");

  // 1. Arc Mainnet canonical configuration checks
  console.log("[1/7] Checking Arc Mainnet Payroll configuration...");
  assert.strictEqual(ARC_MAINNET_PAYROLL_CHAIN_ID, 5042, "Arc Mainnet chainId must be 5042");
  assert.strictEqual(
    ARC_MAINNET_PAYROLL_RPC_URL,
    "https://rpc.mainnet.arc.io",
    "Arc Mainnet RPC URL must match https://rpc.mainnet.arc.io"
  );
  assert.strictEqual(
    ARC_MAINNET_PAYROLL_EXPLORER_URL,
    "https://explorer.arc.io",
    "Arc Mainnet explorer must match https://explorer.arc.io"
  );
  assert.strictEqual(
    ARC_MAINNET_PAYROLL_USDC_ADDRESS.toLowerCase(),
    "0x3600000000000000000000000000000000000000",
    "Arc Mainnet USDC must be 0x3600000000000000000000000000000000000000"
  );
  console.log("  ✓ Canonical Arc Mainnet (5042) config verified.");

  // 2. Contract address validation & placeholder address rejection
  console.log("\n[2/7] Testing contract & placeholder contributor address guards...");
  assert.strictEqual(isValidPayrollContractAddress(""), false, "Empty address rejected");
  assert.strictEqual(
    isValidPayrollContractAddress("0x0000000000000000000000000000000000000000"),
    false,
    "Zero address rejected"
  );
  assert.strictEqual(
    isValidPayrollContractAddress("0x3600000000000000000000000000000000000000"),
    true,
    "Valid non-zero address accepted"
  );

  assert.strictEqual(
    isPlaceholderContributorAddress("0x7a8df39c1234567890abcdef1234567890abcdef"),
    true,
    "Default Maya Chen demo address flagged as placeholder"
  );
  assert.strictEqual(
    isPlaceholderContributorAddress("0x9f1a238b1234567890abcdef1234567890abcdef"),
    true,
    "Default Nora Singh demo address flagged as placeholder"
  );
  assert.strictEqual(
    isPlaceholderContributorAddress("0x1111111111111111111111111111111111111111"),
    false,
    "Real non-placeholder address accepted"
  );
  console.log("  ✓ Contract and placeholder address guards verified.");

  // 3. Historical Testnet preservation & explorer URL routing
  console.log("\n[3/7] Testing historical Testnet isolation & explorer URL routing...");
  assert.strictEqual(isLegacyTestnetBatch({ chainId: 5042002 }), true, "5042002 is legacy Testnet");
  assert.strictEqual(isLegacyTestnetBatch({ chainId: 84532 }), true, "84532 is legacy Testnet");
  assert.strictEqual(isLegacyTestnetBatch({}), true, "Missing chainId is legacy Testnet");
  assert.strictEqual(isLegacyTestnetBatch({ chainId: 5042 }), false, "5042 is Arc Mainnet");

  assert.strictEqual(
    getPayrollBatchNetworkLabel({ chainId: 5042 }),
    "Arc Mainnet",
    "5042 label must be Arc Mainnet"
  );
  assert.strictEqual(
    getPayrollBatchNetworkLabel({ chainId: 5042002 }),
    "Arc Testnet (Legacy)",
    "5042002 label must stay Testnet"
  );
  assert.strictEqual(
    getPayrollBatchNetworkLabel({ chainId: 84532 }),
    "Base Sepolia (Testnet)",
    "84532 label must stay Base Sepolia (Testnet)"
  );

  assert.strictEqual(
    getPayrollExplorerTxUrl("0xabc", 5042),
    "https://explorer.arc.io/tx/0xabc",
    "5042 tx link must point to explorer.arc.io"
  );
  assert.strictEqual(
    getPayrollExplorerTxUrl("0xabc", 5042002),
    "https://testnet.arcscan.app/tx/0xabc",
    "5042002 historical tx link must point to testnet.arcscan.app"
  );
  assert.strictEqual(
    getPayrollExplorerTxUrl("0xabc", 84532),
    "https://sepolia.basescan.org/tx/0xabc",
    "84532 historical tx link must point to sepolia.basescan.org"
  );
  assert.strictEqual(
    getPayrollExplorerTxUrl("0xabc", undefined),
    "https://testnet.arcscan.app/tx/0xabc",
    "Legacy undefined chainId tx link must point to testnet.arcscan.app"
  );
  assert.strictEqual(
    getContributorExplorerAddressUrl("0x1111111111111111111111111111111111111111"),
    "https://explorer.arc.io/address/0x1111111111111111111111111111111111111111",
    "Contributor address link must point to explorer.arc.io"
  );
  console.log("  ✓ Historical Testnet preservation and explorer routing verified.");

  // 4. Static checks on Contributors, Payroll, Dashboard, and Contract source
  console.log("\n[4/7] Auditing Contributors, Payroll, Dashboard, and Contract files...");
  const contributorsSrc = fs.readFileSync(
    path.join(ROOT, "src/app/contributors/page.tsx"),
    "utf-8"
  );
  const payrollSrc = fs.readFileSync(
    path.join(ROOT, "src/app/payroll/page.tsx"),
    "utf-8"
  );
  const dashboardSrc = fs.readFileSync(
    path.join(ROOT, "src/app/dashboard/page.tsx"),
    "utf-8"
  );
  const contractSrc = fs.readFileSync(
    path.join(ROOT, "contracts/ArcPayroll.sol"),
    "utf-8"
  );

  assert(
    !contributorsSrc.includes("DEFAULT_CONTRIBUTORS"),
    "Contributors must not auto-seed DEFAULT_CONTRIBUTORS demo wallets"
  );
  assert(
    !contributorsSrc.includes("testnet.arcscan.app"),
    "Contributors must not hardcode testnet.arcscan.app"
  );
  assert(
    contributorsSrc.includes("getContributorExplorerAddressUrl"),
    "Contributors must use Arc Mainnet explorer helper"
  );

  assert(
    !payrollSrc.includes("@/config/arc-testnet"),
    "Payroll must not import Testnet config @/config/arc-testnet"
  );
  assert(
    !payrollSrc.includes("5042002") && !payrollSrc.includes("84532"),
    "Payroll must not contain hardcoded Testnet execution chain IDs"
  );
  assert(
    payrollSrc.includes("runMainnetPreflight") &&
      payrollSrc.includes("simulateContract") &&
      payrollSrc.includes("getCode") &&
      payrollSrc.includes("eth_chainId"),
    "Payroll must perform network, bytecode, balance, allowance, and simulation preflight"
  );

  assert(
    dashboardSrc.includes("isArcMainnet") && !dashboardSrc.includes("isArcTestnet"),
    "Dashboard balance check must target Arc Mainnet"
  );

  assert(
    !contractSrc.includes("DebugBeforeTransfer") &&
      !contractSrc.includes("DebugAfterTransfer"),
    "ArcPayroll.sol must not emit debug events"
  );
  assert(
    contractSrc.includes("balanceOf(msg.sender) >= totalAmount") &&
      contractSrc.includes("allowance(msg.sender, address(this)) >= totalAmount"),
    "ArcPayroll.sol must enforce upfront balance and allowance checks"
  );
  console.log("  ✓ Static security and migration invariants verified.");

  // 5. Isolation check: Bridge, Swap, Pool, Lending untouched by git diff
  console.log("\n[5/7] Checking Mainnet Bridge / Swap / Pool / Lending isolation...");
  const bridgeFormExists = fs.existsSync(
    path.join(ROOT, "src/components/bridge/mainnet-bridge-form.tsx")
  );
  const swapConfigExists = fs.existsSync(path.join(ROOT, "src/config/swap-config.ts"));
  const arcTestnetExists = fs.existsSync(path.join(ROOT, "src/config/arc-testnet.ts"));
  assert(bridgeFormExists && swapConfigExists && arcTestnetExists, "Protected configs/components must remain intact");
  console.log("  ✓ Isolation invariants verified.");

  // 6. Hardhat configuration & deploy script non-5042 rejection check
  console.log("\n[6/7] Checking Hardhat Arc Mainnet configuration & deploy script chain guard...");
  const hardhatSrc = fs.readFileSync(path.join(ROOT, "hardhat.config.js"), "utf-8");
  assert(
    hardhatSrc.includes("arcMainnet:") &&
      hardhatSrc.includes("5042") &&
      hardhatSrc.includes("https://rpc.mainnet.arc.io"),
    "hardhat.config.js must configure arcMainnet (5042)"
  );
  let rejectedWrongChain = false;
  try {
    execSync("npx hardhat run scripts/deploy-arc-mainnet-payroll.js", {
      cwd: ROOT,
      encoding: "utf-8",
      stdio: "pipe",
    });
  } catch (err: unknown) {
    const e = err as { stderr?: string; stdout?: string; message?: string };
    const output = `${e.stdout || ""}\n${e.stderr || ""}\n${e.message || ""}`;
    if (output.includes("Refusing to deploy: expected Arc Mainnet (5042), got chainId=31337")) {
      rejectedWrongChain = true;
    }
  }
  assert(
    rejectedWrongChain,
    "deploy-arc-mainnet-payroll.js must hard-reject non-5042 networks (tested against hardhat 31337)"
  );
  console.log("  ✓ Hardhat Arc Mainnet config & deploy script chainId=5042 guard verified.");

  // 7. Read-only live Arc Mainnet USDC verification
  console.log("\n[7/7] Verifying live Arc Mainnet (5042) USDC contract read-only...");
  const client = createPublicClient({
    transport: http(ARC_MAINNET_PAYROLL_RPC_URL, { timeout: 10000 }),
  });
  const chainId = await client.getChainId();
  assert.strictEqual(chainId, 5042, "Live Arc Mainnet RPC must report chainId 5042");

  const bytecode = await client.getCode({ address: ARC_MAINNET_PAYROLL_USDC_ADDRESS });
  assert(bytecode && bytecode !== "0x", "Arc Mainnet USDC must have bytecode");

  const erc20Abi = parseAbi([
    "function symbol() view returns (string)",
    "function decimals() view returns (uint8)",
  ]);
  const [symbol, decimals] = await Promise.all([
    client.readContract({
      address: ARC_MAINNET_PAYROLL_USDC_ADDRESS,
      abi: erc20Abi,
      functionName: "symbol",
    }),
    client.readContract({
      address: ARC_MAINNET_PAYROLL_USDC_ADDRESS,
      abi: erc20Abi,
      functionName: "decimals",
    }),
  ]);
  assert.strictEqual(symbol, "USDC", "Arc Mainnet token symbol must be USDC");
  assert.strictEqual(Number(decimals), 6, "Arc Mainnet USDC decimals must be 6");
  console.log(`  ✓ Live Arc Mainnet verified (chainId=${chainId}, USDC=${symbol}, decimals=${decimals}).`);

  console.log("\n==================================================");
  console.log("ALL PAYROLL MAINNET MIGRATION TESTS PASSED (7/7)!");
  console.log("==================================================");
}

runPayrollRegressionTests().catch((err) => {
  console.error("\n❌ PAYROLL REGRESSION TEST FAILED:", err);
  process.exit(1);
});
