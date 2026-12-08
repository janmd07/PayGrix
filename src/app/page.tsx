import Image from "next/image";
import Link from "next/link";
import {
  ArrowLeftRight,
  ArrowRight,
  ArrowUpRight,
  Check,
  CircleDollarSign,
  Layers3,
  LockKeyhole,
  Network,
  Repeat2,
  ShieldCheck,
  Wallet,
  Users,
} from "lucide-react";

const capabilities = [
  {
    number: "01",
    title: "Stablecoin payments",
    description:
      "Send stablecoin payments through a simple workspace, with onchain settlement on Arc.",
    detail: "PAY · ARC MAINNET",
    href: "/pay",
    icon: CircleDollarSign,
  },
  {
    number: "02",
    title: "Contributor payroll",
    description:
      "Organize contributors, prepare payout cycles, review batches, and manage USDC payroll.",
    detail: "PAYROLL · ARC MAINNET",
    href: "/payroll",
    icon: Users,
  },
  {
    number: "03",
    title: "Stablecoin swaps",
    description:
      "Swap supported stablecoins on Arc and Base through integrated decentralized exchanges.",
    detail: "SWAP · ARC + BASE",
    href: "/swap",
    icon: Repeat2,
  },
  {
    number: "04",
    title: "Cross-chain bridge",
    description:
      "Move supported stablecoins between Arc and Base with transaction activity visible onchain.",
    detail: "BRIDGE · ARC ↔ BASE",
    href: "/bridge",
    icon: ArrowLeftRight,
  },
];

const networks = [
  { name: "Arc", role: "Payments · Payroll · Swap · Bridge", mark: "A" },
  { name: "Base", role: "Swap · Bridge", mark: "B" },
];

export default function LandingPage() {
  return (
    <main className="relative min-h-screen overflow-hidden bg-[#070b16] text-white selection:bg-cyan-300/25 selection:text-white">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[760px] overflow-hidden" aria-hidden="true">
        <div className="absolute -left-48 -top-64 h-[620px] w-[620px] rounded-full bg-cyan-500/[0.10] blur-[130px]" />
        <div className="absolute -right-40 -top-56 h-[640px] w-[640px] rounded-full bg-indigo-500/[0.16] blur-[140px]" />
        <div className="absolute left-1/2 top-40 h-[440px] w-[760px] -translate-x-1/2 rounded-full bg-blue-500/[0.08] blur-[120px]" />
        <div className="absolute inset-0 opacity-[0.13]" style={{ backgroundImage: "linear-gradient(rgba(148,163,184,.12) 1px, transparent 1px), linear-gradient(90deg, rgba(148,163,184,.12) 1px, transparent 1px)", backgroundSize: "72px 72px", maskImage: "linear-gradient(to bottom, black, transparent 88%)" }} />
      </div>

      <header className="relative z-20 mx-auto flex max-w-7xl items-center justify-between px-5 py-5 sm:px-8 lg:px-10">
        <Link href="/" className="flex items-center gap-3" aria-label="PayGrix home">
          <span className="relative flex h-10 w-10 items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-white/[0.06]">
            <Image src="/paygrid-logo.png" alt="PayGrix" fill sizes="40px" className="object-contain p-1" priority />
          </span>
          <span className="text-lg font-semibold tracking-tight">PayGrix</span>
        </Link>

        <nav className="hidden items-center gap-8 text-sm text-slate-300 md:flex" aria-label="Main navigation">
          <Link href="#platform" className="transition hover:text-white">Platform</Link>
          <Link href="#networks" className="transition hover:text-white">Networks</Link>
          <Link href="/bridge" className="transition hover:text-white">Bridge</Link>
          <Link href="/swap" className="transition hover:text-white">Swap</Link>
        </nav>

        <Link
          href="/dashboard"
          className="inline-flex h-10 items-center gap-2 rounded-full border border-white/15 bg-white/[0.07] px-4 text-sm font-medium text-white transition hover:border-cyan-300/40 hover:bg-white/[0.11]"
        >
          Open workspace <ArrowUpRight className="h-4 w-4" />
        </Link>
      </header>

      <section className="relative z-10 mx-auto grid min-h-[680px] max-w-7xl items-center gap-14 px-5 pb-24 pt-16 sm:px-8 lg:grid-cols-[1.02fr_.98fr] lg:px-10 lg:pb-32 lg:pt-20">
        <div className="max-w-2xl">
          <div className="mb-7 inline-flex items-center gap-2 rounded-full border border-cyan-300/20 bg-cyan-300/[0.07] px-3.5 py-2 text-xs font-medium tracking-wide text-cyan-100">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,.8)]" />
            STABLECOIN FINANCIAL INFRASTRUCTURE
          </div>

          <h1 className="max-w-[760px] text-5xl font-semibold leading-[1.04] tracking-[-0.055em] text-white sm:text-6xl lg:text-[76px]">
            Move money.
            <span className="mt-2 block bg-gradient-to-r from-cyan-200 via-blue-300 to-violet-300 bg-clip-text text-transparent">
              Build with confidence.
            </span>
          </h1>

          <p className="mt-7 max-w-xl text-base leading-8 text-slate-400 sm:text-lg">
            PayGrix brings stablecoin payments, contributor payroll, swaps, and cross-chain transfers into one clear onchain workspace.
          </p>

          <div className="mt-9 flex flex-col gap-3 sm:flex-row">
            <Link href="/dashboard" className="inline-flex h-13 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-500 to-indigo-500 px-6 py-3.5 text-sm font-semibold text-white shadow-[0_12px_40px_rgba(59,130,246,.22)] transition hover:-translate-y-0.5 hover:shadow-[0_16px_48px_rgba(59,130,246,.32)]">
              Open PayGrix <ArrowRight className="h-4 w-4" />
            </Link>
            <Link href="#platform" className="inline-flex h-13 items-center justify-center rounded-xl border border-white/12 bg-white/[0.04] px-6 py-3.5 text-sm font-medium text-slate-200 transition hover:border-white/25 hover:bg-white/[0.07]">
              Explore the platform
            </Link>
          </div>

          <div className="mt-10 flex flex-wrap items-center gap-x-6 gap-y-3 text-xs text-slate-500">
            <span className="inline-flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-emerald-400" /> Non-custodial approach</span>
            <span className="inline-flex items-center gap-2"><Network className="h-4 w-4 text-cyan-300" /> Built across Arc and Base</span>
          </div>
        </div>

        <div className="relative mx-auto w-full max-w-[560px]">
          <div className="absolute -inset-8 rounded-[36px] bg-gradient-to-br from-cyan-400/10 via-blue-500/10 to-violet-500/10 blur-3xl" aria-hidden="true" />
          <div className="relative overflow-hidden rounded-[28px] border border-white/10 bg-[#0c1425]/90 p-5 shadow-[0_35px_100px_rgba(0,0,0,.5)] backdrop-blur-xl sm:p-7">
            <div className="flex items-center justify-between border-b border-white/[0.08] pb-5">
              <div>
                <p className="text-xs font-medium uppercase tracking-[0.18em] text-slate-500">PayGrix workspace</p>
                <p className="mt-1 text-lg font-semibold text-white">One place to operate</p>
              </div>
              <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-cyan-300/15 bg-cyan-300/[0.08] text-cyan-200">
                <Layers3 className="h-5 w-5" />
              </div>
            </div>

            <div className="mt-6 grid grid-cols-2 gap-3">
              <div className="rounded-2xl border border-white/[0.08] bg-white/[0.035] p-4">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-400/10 text-blue-300"><Wallet className="h-4 w-4" /></div>
                <p className="mt-4 text-sm font-semibold text-white">Pay & Payroll</p>
                <p className="mt-1 text-xs leading-5 text-slate-500">Organize stablecoin payouts on Arc</p>
              </div>
              <div className="rounded-2xl border border-white/[0.08] bg-white/[0.035] p-4">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-400/10 text-violet-300"><Repeat2 className="h-4 w-4" /></div>
                <p className="mt-4 text-sm font-semibold text-white">Swap</p>
                <p className="mt-1 text-xs leading-5 text-slate-500">Exchange supported stablecoins</p>
              </div>
              <div className="rounded-2xl border border-white/[0.08] bg-white/[0.035] p-4">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-cyan-400/10 text-cyan-200"><ArrowLeftRight className="h-4 w-4" /></div>
                <p className="mt-4 text-sm font-semibold text-white">Bridge</p>
                <p className="mt-1 text-xs leading-5 text-slate-500">Move supported assets cross-chain</p>
              </div>
              <div className="rounded-2xl border border-white/[0.08] bg-white/[0.035] p-4">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-400/10 text-emerald-300"><LockKeyhole className="h-4 w-4" /></div>
                <p className="mt-4 text-sm font-semibold text-white">Wallet control</p>
                <p className="mt-1 text-xs leading-5 text-slate-500">Keep control of your connected wallet</p>
              </div>
            </div>

            <div className="mt-5 rounded-2xl border border-white/[0.08] bg-[#101c30] p-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs text-slate-500">Supported mainnets</p>
                  <p className="mt-1 text-sm font-medium text-white">Arc and Base</p>
                </div>
                <div className="flex -space-x-2">
                  <span className="flex h-9 w-9 items-center justify-center rounded-full border-2 border-[#101c30] bg-indigo-500 text-sm font-bold">A</span>
                  <span className="flex h-9 w-9 items-center justify-center rounded-full border-2 border-[#101c30] bg-blue-500 text-sm font-bold">B</span>
                </div>
              </div>
            </div>
            <p className="mt-4 text-[11px] leading-5 text-slate-500">Illustrative platform overview. Available features and networks depend on the selected product and supported assets.</p>
          </div>
        </div>
      </section>

      <section id="platform" className="relative z-10 border-y border-white/[0.07] bg-white/[0.018]">
        <div className="mx-auto max-w-7xl px-5 py-24 sm:px-8 lg:px-10">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-cyan-300">The platform</p>
            <h2 className="mt-4 text-3xl font-semibold tracking-[-0.04em] text-white sm:text-5xl">Stablecoin operations, made clearer.</h2>
            <p className="mt-5 text-base leading-7 text-slate-400">A focused set of tools for moving, managing, and exchanging stablecoins across supported networks.</p>
          </div>

          <div className="mt-12 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {capabilities.map((item) => (
              <Link key={item.number} href={item.href} className="group flex min-h-[270px] flex-col rounded-2xl border border-white/[0.09] bg-[#0c1424]/80 p-6 transition duration-300 hover:-translate-y-1 hover:border-cyan-300/25 hover:bg-[#101c30]">
                <div className="flex items-center justify-between">
                  <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-white/10 bg-white/[0.045] text-cyan-200 transition group-hover:border-cyan-300/20 group-hover:bg-cyan-300/10"><item.icon className="h-5 w-5" /></span>
                  <span className="text-xs font-medium tracking-widest text-slate-600">{item.number}</span>
                </div>
                <h3 className="mt-7 text-lg font-semibold text-white">{item.title}</h3>
                <p className="mt-3 text-sm leading-6 text-slate-400">{item.description}</p>
                <div className="mt-auto flex items-center justify-between pt-6">
                  <span className="text-[10px] font-semibold tracking-[0.14em] text-slate-500">{item.detail}</span>
                  <ArrowUpRight className="h-4 w-4 text-slate-500 transition group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-cyan-200" />
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section id="networks" className="relative z-10 mx-auto max-w-7xl px-5 py-24 sm:px-8 lg:px-10">
        <div className="grid gap-12 lg:grid-cols-[.8fr_1.2fr] lg:items-center">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-cyan-300">Network support</p>
            <h2 className="mt-4 text-3xl font-semibold tracking-[-0.04em] text-white sm:text-4xl">Built for connected stablecoin ecosystems.</h2>
            <p className="mt-5 max-w-lg text-sm leading-7 text-slate-400">PayGrix currently supports selected operations across Arc and Base Mainnets, with additional capabilities evolving over time.</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {networks.map((network) => (
              <div key={network.name} className="rounded-2xl border border-white/[0.09] bg-white/[0.035] p-6">
                <div className="flex items-center gap-3">
                  <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-blue-500 to-indigo-500 text-lg font-bold text-white">{network.mark}</span>
                  <div>
                    <h3 className="font-semibold text-white">{network.name} Mainnet</h3>
                    <p className="mt-1 text-xs text-slate-500">Supported network</p>
                  </div>
                </div>
                <p className="mt-5 text-sm text-slate-300">{network.role}</p>
                <div className="mt-5 flex items-center gap-2 text-xs text-emerald-300"><Check className="h-4 w-4" /> Supported operations</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="relative z-10 px-5 pb-24 sm:px-8 lg:px-10">
        <div className="mx-auto max-w-7xl overflow-hidden rounded-[28px] border border-cyan-300/15 bg-gradient-to-br from-[#10213a] via-[#10182d] to-[#17132e] px-7 py-12 sm:px-12 sm:py-14">
          <div className="grid gap-8 lg:grid-cols-[1fr_auto] lg:items-center">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-cyan-200">Get started</p>
              <h2 className="mt-4 text-3xl font-semibold tracking-[-0.04em] text-white sm:text-4xl">Bring your stablecoin operations into one workspace.</h2>
              <p className="mt-4 text-sm leading-7 text-slate-300">Connect your wallet to explore the tools available on supported networks.</p>
            </div>
            <Link href="/dashboard" className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-white px-5 text-sm font-semibold text-slate-950 transition hover:bg-cyan-100">Open workspace <ArrowRight className="h-4 w-4" /></Link>
          </div>
        </div>
      </section>

      <footer className="relative z-10 border-t border-white/[0.08] bg-[#060a13]">
        <div className="mx-auto max-w-7xl px-5 py-12 sm:px-8 lg:px-10">
          <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-[1.4fr_.7fr_.7fr]">
            <div>
              <Link href="/" className="inline-flex items-center gap-3">
                <span className="relative h-9 w-9 overflow-hidden rounded-xl border border-white/10 bg-white/[0.06]"><Image src="/paygrid-logo.png" alt="" fill sizes="36px" className="object-contain p-1" /></span>
                <span className="text-lg font-semibold text-white">PayGrix</span>
              </Link>
              <p className="mt-4 max-w-sm text-sm leading-6 text-slate-500">Non-custodial stablecoin payments, payroll, swaps, and cross-chain transfers across supported networks.</p>
              <div className="mt-5 flex flex-wrap gap-3 text-sm">
                <a href="https://x.com/janmd07" target="_blank" rel="noopener noreferrer" className="text-slate-400 transition hover:text-white">X / Updates <ArrowUpRight className="inline h-3.5 w-3.5" /></a>
                <a href="https://github.com/janmd07/PayGrix" target="_blank" rel="noopener noreferrer" className="text-slate-400 transition hover:text-white">GitHub <ArrowUpRight className="inline h-3.5 w-3.5" /></a>
              </div>
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-300">Product</p>
              <ul className="mt-4 space-y-3 text-sm text-slate-500">
                <li><Link className="transition hover:text-white" href="/pay">Pay</Link></li>
                <li><Link className="transition hover:text-white" href="/payroll">Payroll</Link></li>
                <li><Link className="transition hover:text-white" href="/swap">Swap</Link></li>
                <li><Link className="transition hover:text-white" href="/bridge">Bridge</Link></li>
                <li><Link className="transition hover:text-white" href="/lending">Lending</Link></li>
              </ul>
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-300">Resources</p>
              <ul className="mt-4 space-y-3 text-sm text-slate-500">
                <li><a className="transition hover:text-white" href="https://explorer.arc.io" target="_blank" rel="noopener noreferrer">Arc Explorer <ArrowUpRight className="inline h-3.5 w-3.5" /></a></li>
                <li><Link className="transition hover:text-white" href="/terms">Terms of Service</Link></li>
                <li><Link className="transition hover:text-white" href="/privacy">Privacy Policy</Link></li>
                <li><Link className="transition hover:text-white" href="/settings">Settings</Link></li>
              </ul>
            </div>
          </div>
          <div className="mt-10 flex flex-col gap-3 border-t border-white/[0.07] pt-6 text-xs text-slate-600 sm:flex-row sm:items-center sm:justify-between">
            <span>© {new Date().getFullYear()} PayGrix. All rights reserved.</span>
            <span>Built for stablecoin operations.</span>
          </div>
        </div>
      </footer>
    </main>
  );
}
