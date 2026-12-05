const { expect } = require("chai");
const { ethers } = require("hardhat");

describe("ArcPayroll (Arc Mainnet Readiness)", function () {
  let owner;
  let companyA;
  let companyB;
  let alice;
  let bob;
  let mockUsdc;
  let payroll;

  const ONE_USDC = 1_000_000n;

  beforeEach(async function () {
    [owner, companyA, companyB, alice, bob] = await ethers.getSigners();

    const MockUSDC = await ethers.getContractFactory("MockUSDC");
    mockUsdc = await MockUSDC.deploy();
    await mockUsdc.waitForDeployment();

    const ArcPayroll = await ethers.getContractFactory("ArcPayroll");
    payroll = await ArcPayroll.deploy(await mockUsdc.getAddress());
    await payroll.waitForDeployment();
  });

  describe("Deployment & Constructor Validation", function () {
    it("rejects zero USDC address", async function () {
      const ArcPayroll = await ethers.getContractFactory("ArcPayroll");
      await expect(ArcPayroll.deploy(ethers.ZeroAddress)).to.be.revertedWith(
        "ArcPayroll: USDC token address cannot be zero"
      );
    });

    it("rejects non-contract EOA address for USDC", async function () {
      const ArcPayroll = await ethers.getContractFactory("ArcPayroll");
      await expect(ArcPayroll.deploy(alice.address)).to.be.revertedWith(
        "ArcPayroll: USDC token address must be a contract"
      );
    });

    it("stores immutable USDC address, sets owner, and starts unpaused", async function () {
      expect(await payroll.getUsdcToken()).to.equal(await mockUsdc.getAddress());
      expect(await payroll.owner()).to.equal(owner.address);
      expect(await payroll.paused()).to.equal(false);
    });
  });

  describe("Batch Payout Execution & Multi-Company Access", function () {
    it("allows any company wallet (non-owner) to approve and execute batch payroll", async function () {
      const payAlice = 1250n * ONE_USDC;
      const payBob = 750n * ONE_USDC;
      const total = payAlice + payBob;

      await mockUsdc.mint(companyA.address, 5000n * ONE_USDC);
      await mockUsdc.connect(companyA).approve(await payroll.getAddress(), total);

      await expect(
        payroll.connect(companyA).batchPayEmployees([alice.address, bob.address], [payAlice, payBob])
      )
        .to.emit(payroll, "SalaryPaid")
        .withArgs(alice.address, payAlice)
        .and.to.emit(payroll, "SalaryPaid")
        .withArgs(bob.address, payBob)
        .and.to.emit(payroll, "BatchPayrollExecuted")
        .withArgs(companyA.address, total, 2n);

      expect(await mockUsdc.balanceOf(alice.address)).to.equal(payAlice);
      expect(await mockUsdc.balanceOf(bob.address)).to.equal(payBob);
      expect(await mockUsdc.balanceOf(companyA.address)).to.equal(3000n * ONE_USDC);
    });

    it("allows a second independent company wallet to execute its own payroll", async function () {
      const payAlice = 500n * ONE_USDC;
      await mockUsdc.mint(companyB.address, payAlice);
      await mockUsdc.connect(companyB).approve(await payroll.getAddress(), payAlice);

      await expect(payroll.connect(companyB).batchPayEmployees([alice.address], [payAlice]))
        .to.emit(payroll, "BatchPayrollExecuted")
        .withArgs(companyB.address, payAlice, 1n);

      expect(await mockUsdc.balanceOf(alice.address)).to.equal(payAlice);
      expect(await mockUsdc.balanceOf(companyB.address)).to.equal(0n);
    });

    it("computes batch total accurately via getBatchTotal", async function () {
      expect(await payroll.getBatchTotal([100n * ONE_USDC, 250n * ONE_USDC, 50n * ONE_USDC])).to.equal(
        400n * ONE_USDC
      );
    });

    it("does not emit removed debug events", async function () {
      const fragmentNames = payroll.interface.fragments
        .filter((f) => f.type === "event")
        .map((f) => f.name);
      expect(fragmentNames).to.not.include("DebugBeforeTransfer");
      expect(fragmentNames).to.not.include("DebugAfterTransfer");
      expect(fragmentNames).to.include("SalaryPaid");
      expect(fragmentNames).to.include("BatchPayrollExecuted");
    });
  });

  describe("Validation, Balance, Allowance, Pause & Access Control", function () {
    it("reverts on empty recipients list", async function () {
      await expect(payroll.connect(companyA).batchPayEmployees([], [])).to.be.revertedWith(
        "ArcPayroll: Recipients list cannot be empty"
      );
    });

    it("reverts on array length mismatch", async function () {
      await expect(
        payroll.connect(companyA).batchPayEmployees([alice.address, bob.address], [10n * ONE_USDC])
      ).to.be.revertedWith("ArcPayroll: Recipients and amounts arrays length mismatch");
    });

    it("reverts before transferring any funds if later recipient is zero address", async function () {
      const payAlice = 100n * ONE_USDC;
      await mockUsdc.mint(companyA.address, 500n * ONE_USDC);
      await mockUsdc.connect(companyA).approve(await payroll.getAddress(), 500n * ONE_USDC);

      await expect(
        payroll
          .connect(companyA)
          .batchPayEmployees([alice.address, ethers.ZeroAddress], [payAlice, payAlice])
      ).to.be.revertedWith("ArcPayroll: Employee address cannot be the zero address");

      expect(await mockUsdc.balanceOf(alice.address)).to.equal(0n);
      expect(await mockUsdc.balanceOf(companyA.address)).to.equal(500n * ONE_USDC);
    });

    it("reverts before transferring any funds if later amount is zero", async function () {
      const payAlice = 100n * ONE_USDC;
      await mockUsdc.mint(companyA.address, 500n * ONE_USDC);
      await mockUsdc.connect(companyA).approve(await payroll.getAddress(), 500n * ONE_USDC);

      await expect(
        payroll.connect(companyA).batchPayEmployees([alice.address, bob.address], [payAlice, 0n])
      ).to.be.revertedWith("ArcPayroll: Pay amount must be greater than zero");

      expect(await mockUsdc.balanceOf(alice.address)).to.equal(0n);
    });

    it("reverts with clear message on insufficient USDC balance", async function () {
      const payEach = 100n * ONE_USDC;
      await mockUsdc.mint(companyA.address, 150n * ONE_USDC);
      await mockUsdc.connect(companyA).approve(await payroll.getAddress(), 200n * ONE_USDC);

      await expect(
        payroll.connect(companyA).batchPayEmployees([alice.address, bob.address], [payEach, payEach])
      ).to.be.revertedWith("ArcPayroll: Insufficient USDC balance");
    });

    it("reverts with clear message on insufficient USDC allowance", async function () {
      const payEach = 100n * ONE_USDC;
      await mockUsdc.mint(companyA.address, 500n * ONE_USDC);
      await mockUsdc.connect(companyA).approve(await payroll.getAddress(), 150n * ONE_USDC);

      await expect(
        payroll.connect(companyA).batchPayEmployees([alice.address, bob.address], [payEach, payEach])
      ).to.be.revertedWith("ArcPayroll: Insufficient USDC allowance");
    });

    it("restricts pause/unpause to owner and blocks payouts while paused", async function () {
      await expect(payroll.connect(companyA).pause()).to.be.revertedWithCustomError(
        payroll,
        "OwnableUnauthorizedAccount"
      );

      await payroll.connect(owner).pause();
      expect(await payroll.paused()).to.equal(true);

      await mockUsdc.mint(companyA.address, 200n * ONE_USDC);
      await mockUsdc.connect(companyA).approve(await payroll.getAddress(), 200n * ONE_USDC);

      await expect(
        payroll.connect(companyA).batchPayEmployees([alice.address], [100n * ONE_USDC])
      ).to.be.revertedWithCustomError(payroll, "EnforcedPause");

      await payroll.connect(owner).unpause();
      await expect(
        payroll.connect(companyA).batchPayEmployees([alice.address], [100n * ONE_USDC])
      ).to.emit(payroll, "BatchPayrollExecuted");
    });
  });
});
