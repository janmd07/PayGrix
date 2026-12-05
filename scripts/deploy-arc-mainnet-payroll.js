const hre = require("hardhat");

async function main() {
  const ARC_MAINNET_CHAIN_ID = 5042;
  const ARC_MAINNET_USDC = "0x3600000000000000000000000000000000000000";

  console.log("==================================================");
  console.log("Arc Mainnet Payroll Smart Contract Deployment");
  console.log("==================================================");

  const network = await hre.ethers.provider.getNetwork();
  const chainId = Number(network.chainId);
  if (chainId !== ARC_MAINNET_CHAIN_ID) {
    throw new Error(
      `Refusing to deploy: expected Arc Mainnet (${ARC_MAINNET_CHAIN_ID}), got chainId=${chainId}`
    );
  }

  const [deployer] = await hre.ethers.getSigners();
  if (!deployer) {
    throw new Error("No deployer signer found. Ensure PRIVATE_KEY is configured.");
  }

  const nativeBalance = await hre.ethers.provider.getBalance(deployer.address);
  console.log(`Network:         Arc Mainnet (${chainId})`);
  console.log(`Deployer:        ${deployer.address}`);
  console.log(`Native Balance:  ${hre.ethers.formatEther(nativeBalance)} USDC`);

  if (nativeBalance === 0n) {
    throw new Error("Deployer has 0 native gas balance on Arc Mainnet.");
  }

  // Verify Arc Mainnet USDC token contract before deploying
  const usdcCode = await hre.ethers.provider.getCode(ARC_MAINNET_USDC);
  if (!usdcCode || usdcCode === "0x") {
    throw new Error(`USDC address ${ARC_MAINNET_USDC} has no bytecode on chainId ${chainId}`);
  }

  const usdc = new hre.ethers.Contract(
    ARC_MAINNET_USDC,
    [
      "function symbol() view returns (string)",
      "function decimals() view returns (uint8)",
    ],
    hre.ethers.provider
  );
  const [symbol, decimals] = await Promise.all([usdc.symbol(), usdc.decimals()]);
  if (symbol !== "USDC" || Number(decimals) !== 6) {
    throw new Error(`Unexpected USDC metadata: symbol=${symbol}, decimals=${decimals}`);
  }
  console.log(`Verified USDC:   ${ARC_MAINNET_USDC} (${symbol}, ${decimals} decimals)`);

  const ArcPayroll = await hre.ethers.getContractFactory("ArcPayroll");
  const payroll = await ArcPayroll.deploy(ARC_MAINNET_USDC);
  await payroll.waitForDeployment();

  const deployedAddress = await payroll.getAddress();
  const deployTx = payroll.deploymentTransaction();

  // Post-deployment verification
  const bytecode = await hre.ethers.provider.getCode(deployedAddress);
  if (!bytecode || bytecode === "0x") {
    throw new Error(`No bytecode found at deployed address ${deployedAddress}`);
  }

  const [owner, configuredUsdc, isPaused] = await Promise.all([
    payroll.owner(),
    payroll.getUsdcToken(),
    payroll.paused(),
  ]);

  if (configuredUsdc.toLowerCase() !== ARC_MAINNET_USDC.toLowerCase()) {
    throw new Error(`Configured USDC mismatch: ${configuredUsdc}`);
  }

  console.log(`Deployed:        ${deployedAddress}`);
  console.log(`Tx Hash:         ${deployTx ? deployTx.hash : "N/A"}`);
  console.log(`Owner:           ${owner}`);
  console.log(`Configured USDC: ${configuredUsdc}`);
  console.log(`Paused:          ${isPaused}`);
  console.log("==================================================");
}

main().catch((error) => {
  console.error("\nArc Mainnet deployment failed:", error);
  process.exitCode = 1;
});
