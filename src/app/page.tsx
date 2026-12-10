"use client";

import Image from "next/image";
import Link from "next/link";
import {
  ArrowLeftRight,
  ArrowRight,
  ArrowUpRight,
  Check,
  CircleDollarSign,
  Repeat2,
  ShieldCheck,
  Users,
} from "lucide-react";

const capabilities = [
  { number: "01", title: "Stablecoin payments", description: "Send stablecoin payments through a simple workspace, with onchain settlement on Arc.", detail: "PAY · ARC MAINNET", href: "/pay", icon: CircleDollarSign },
  { number: "02", title: "Contributor payroll", description: "Organize contributors, prepare payout cycles, review batches, and manage USDC payroll.", detail: "PAYROLL · ARC MAINNET", href: "/payroll", icon: Users },
  { number: "03", title: "Stablecoin swaps", description: "Swap supported stablecoins on Arc and Base through integrated decentralized exchanges.", detail: "SWAP · ARC + BASE", href: "/swap", icon: Repeat2 },
  { number: "04", title: "Cross-chain bridge", description: "Move supported stablecoins between Arc and Base with transaction activity visible onchain.", detail: "BRIDGE · ARC ↔ BASE", href: "/bridge", icon: ArrowLeftRight },
];

// From Uiverse.io by StealthWorm - https://uiverse.io/StealthWorm/spotty-horse-48
// MIT License, Copyright (c) StealthWorm (thierry)
function SpaceNavButton({ href, children, className = "" }: { href: string; children: React.ReactNode; className?: string }) {
  return (
    <Link href={href} className={`paygrix-space-btn ${className}`}>
      <strong>{children}</strong>
      <span className="paygrix-space-stars-wrap" aria-hidden="true">
        <span className="paygrix-space-stars" />
      </span>
      <span className="paygrix-space-glow" aria-hidden="true">
        <span className="paygrix-space-circle" />
        <span className="paygrix-space-circle" />
      </span>
    </Link>
  );
}

// From Uiverse.io by andrew-demchenk0 - https://uiverse.io/andrew-demchenk0/odd-squid-52
// MIT License, Copyright (c) andrew-demchenk0 (A)
function FooterSettingsButton({ href, children, external = false }: { href: string; children: React.ReactNode; external?: boolean }) {
  const content = (
    <>
      <svg xmlns="http://www.w3.org/2000/svg" width="20" viewBox="0 0 20 20" height="20" fill="none" className="paygrix-footer-settings-icon" aria-hidden="true">
        <g strokeWidth="1.5" strokeLinecap="round" stroke="#5d41de">
          <circle r="2.5" cy="10" cx="10" />
          <path fillRule="evenodd" d="m8.39079 2.80235c.53842-1.51424 2.67991-1.51424 3.21831-.00001.3392.95358 1.4284 1.40477 2.3425.97027 1.4514-.68995 2.9657.82427 2.2758 2.27575-.4345.91407.0166 2.00334.9702 2.34248 1.5143.53842 1.5143 2.67996 0 3.21836-.9536.3391-1.4047 1.4284-.9702 2.3425.6899 1.4514-.8244 2.9656-2.2758 2.2757-.9141-.4345-2.0033.0167-2.3425.9703-.5384 1.5142-2.67989 1.5142-3.21831 0-.33914-.9536-1.4284-1.4048-2.34247-.9703-1.45148.6899-2.96571-.8243-2.27575-2.2757.43449-.9141-.01669-2.0034-.97028-2.3425-1.51422-.5384-1.51422-2.67994.00001-3.21836.95358-.33914 1.40476-1.42841.97027-2.34248-.68996-1.45148.82427-2.9657 2.27575-2.27575.91407.4345 2.00333-.01669 2.34247-.97026z" clipRule="evenodd" />
        </g>
      </svg>
      <span className="paygrix-footer-settings-label">{children}</span>
    </>
  );

  return external ? (
    <a className="paygrix-footer-settings-btn" href={href} target="_blank" rel="noopener noreferrer">{content}</a>
  ) : (
    <Link className="paygrix-footer-settings-btn" href={href}>{content}</Link>
  );
}

export default function LandingPage() {
  return (
    <main className="paygrix-cinema min-h-screen overflow-hidden bg-[#050812] text-white selection:bg-cyan-300/25">
      <div className="cinema-backdrop" aria-hidden="true">
        <div className="cinema-glow cinema-glow-a" />
        <div className="cinema-glow cinema-glow-b" />
        <div className="cinema-grid" />
        <div className="cinema-grain" />
      </div>

      <header className="cinema-header relative z-30 mx-auto flex max-w-[1440px] items-center justify-between px-6 py-5 lg:px-12">
        <Link href="/" className="flex items-center gap-3" aria-label="PayGrix home">
          <span className="relative flex h-10 w-10 items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-white/[0.07]">
            <Image src="/paygrid-logo.png" alt="PayGrix" fill sizes="40px" className="object-contain p-1" priority />
          </span>
          <span className="text-lg font-semibold tracking-tight">PayGrix</span>
        </Link>
        <nav className="cinema-nav hidden items-center gap-2 md:flex" aria-label="Main navigation">
          <SpaceNavButton href="#platform">Platform</SpaceNavButton>
          <SpaceNavButton href="#networks">Networks</SpaceNavButton>
          <SpaceNavButton href="/bridge">Bridge</SpaceNavButton>
          <SpaceNavButton href="/swap">Swap</SpaceNavButton>
        </nav>
        <SpaceNavButton href="/dashboard" className="paygrix-space-workspace" >
          <span className="inline-flex items-center gap-2">Open workspace <ArrowUpRight className="h-4 w-4" /></span>
        </SpaceNavButton>
      </header>

      <section className="cinema-hero relative z-10 mx-auto grid min-h-[790px] max-w-[1440px] items-center gap-4 px-6 pb-24 pt-12 lg:grid-cols-[.88fr_1.12fr] lg:px-12 lg:pb-32 lg:pt-10">
        <div className="cinema-copy relative z-20 max-w-[620px]">
          <div className="cinema-eyebrow mb-8 inline-flex items-center gap-3 rounded-full border border-cyan-200/20 bg-cyan-100/[0.055] px-4 py-2 text-[10px] font-semibold tracking-[.22em] text-cyan-100">
            <span className="h-1.5 w-1.5 rounded-full bg-cyan-300 shadow-[0_0_14px_#67e8f9]" />
            THE FUTURE OF STABLECOIN OPERATIONS
          </div>
          <h1 className="cinema-title text-[clamp(3.8rem,7.5vw,7.8rem)] font-semibold leading-[.91] tracking-[-.075em]">
            Money<br />
            <span className="cinema-title-gradient">without</span><br />
            boundaries.
          </h1>
          <p className="mt-8 max-w-[490px] text-base leading-8 text-slate-300/75 sm:text-lg">
            Payments, payroll, swaps and cross-chain transfers. One connected stablecoin workspace, built for the open internet.
          </p>
          <div className="mt-10 flex flex-wrap gap-3">
            <Link href="/dashboard" className="cinema-primary inline-flex h-13 items-center gap-3 rounded-full px-7 py-4 text-sm font-semibold text-white">
              Enter PayGrix <ArrowRight className="h-4 w-4" />
            </Link>
            <Link href="#platform" className="paygrix-donate-btn">
              Discover the platform
            </Link>
          </div>
          <div className="mt-10 flex flex-wrap gap-x-7 gap-y-3 text-xs text-white/45">
            <span className="inline-flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-emerald-300" /> Non-custodial approach</span>
            <span className="inline-flex items-center gap-2"><Check className="h-4 w-4 text-cyan-300" /> Arc + Base Mainnets</span>
          </div>
        </div>

        {/* Hero visual only: premium infrastructure-style network visualization */}
        <div className="cinema-scene paygrix-infrastructure-scene relative mx-auto h-[540px] w-full max-w-[760px] lg:h-[680px]" aria-label="PayGrix infrastructure connecting Arc and Base mainnets">
          <div className="paygrix-infra-ambient" aria-hidden="true" />
          <div className="paygrix-infra-grid" aria-hidden="true" />
          <div className="paygrix-infra-frame">
            <div className="paygrix-infra-topline">
              <span className="paygrix-infra-live"><i /> LIVE NETWORK ROUTING</span>
              <span>PAYGRIX / ECOSYSTEM 01</span>
            </div>
            <div className="paygrix-infra-map">
              <div className="paygrix-infra-connector paygrix-infra-connector-a" aria-hidden="true"><span /></div>
              <div className="paygrix-infra-connector paygrix-infra-connector-b" aria-hidden="true"><span /></div>
              <div className="paygrix-infra-network paygrix-infra-arc">
                <div className="paygrix-infra-network-head">
                  <Image src="/chains/arc.png" alt="Arc" width={46} height={46} className="paygrix-infra-logo" />
                  <div><strong>ARC NETWORK</strong><small>PAYMENTS · PAYROLL</small></div>
                </div>
                <div className="paygrix-infra-network-meta"><span className="paygrix-infra-status"><i /> MAINNET ACTIVE</span><span>01 / NETWORK</span></div>
              </div>
              <div className="paygrix-infra-core">
                <div className="paygrix-infra-core-orbit paygrix-infra-core-orbit-one" />
                <div className="paygrix-infra-core-orbit paygrix-infra-core-orbit-two" />
                <div className="paygrix-infra-core-logo"><Image src="/paygrid-logo.png" alt="PayGrix" fill sizes="112px" className="object-contain" priority /></div>
                <span className="paygrix-infra-core-name">PAYGRIX</span>
                <span className="paygrix-infra-core-caption">SETTLEMENT LAYER</span>
              </div>
              <div className="paygrix-infra-network paygrix-infra-base">
                <div className="paygrix-infra-network-head">
                  <Image src="/chains/base.png" alt="Base" width={46} height={46} className="paygrix-infra-logo" />
                  <div><strong>BASE NETWORK</strong><small>SWAPS · BRIDGE</small></div>
                </div>
                <div className="paygrix-infra-network-meta"><span className="paygrix-infra-status"><i /> MAINNET ACTIVE</span><span>02 / NETWORK</span></div>
              </div>
            </div>
            <div className="paygrix-infra-bottom">
              <div><span className="paygrix-infra-bottom-label">CONNECTED INFRASTRUCTURE</span><strong>One workspace. Two networks.</strong></div>
              <div className="paygrix-infra-flow"><span>ARC</span><i /><span>PAYGRIX</span><i /><span>BASE</span></div>
            </div>
          </div>
          <div className="paygrix-infra-footnote"><span>NON-CUSTODIAL BY DESIGN</span><span>ARC ↔ BASE MAINNETS</span></div>
        </div>
      </section>

      <div className="cinema-marquee relative z-10 border-y border-white/[0.08] py-5">
        <div className="marquee-track">
          {Array.from({ length: 2 }).map((_, i) => (
            <div className="marquee-group" key={i}>
              <span>STABLECOIN PAYMENTS</span><i>✳</i><span>PROGRAMMABLE PAYROLL</span><i>✳</i><span>INSTANT SWAPS</span><i>✳</i><span>CROSS-CHAIN MOVEMENT</span><i>✳</i><span>BUILT ON ARC & BASE</span><i>✳</i>
            </div>
          ))}
        </div>
      </div>

      <section id="platform" className="relative z-10 mx-auto max-w-[1440px] px-6 py-28 lg:px-12 lg:py-36">
        <div className="mb-16 grid gap-8 lg:grid-cols-[1fr_.7fr] lg:items-end">
          <div><p className="text-[10px] font-semibold tracking-[.25em] text-cyan-300">THE PAYGRIX PLATFORM</p><h2 className="mt-5 max-w-3xl text-4xl font-semibold leading-[1.05] tracking-[-.055em] sm:text-6xl">Everything moves.<br /><span className="text-white/40">Nothing feels complicated.</span></h2></div>
          <p className="max-w-md text-sm leading-7 text-white/50 lg:justify-self-end">A connected set of stablecoin tools for teams and individuals. Move value, coordinate payouts and access liquidity across supported networks.</p>
        </div>
        {/* From Uiverse.io by Daniel1227k - https://uiverse.io/Daniel1227k/moody-newt-4
            MIT License, Copyright (c) Daniel1227k (L-Danny) */}
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
          {capabilities.map((item) => (
            <Link key={item.number} href={item.href} className="paygrix-moody-card group relative flex min-h-[290px] flex-col rounded-2xl p-[7px]">
              <b className="paygrix-moody-card-inner" aria-hidden="true" />
              <div className="paygrix-moody-card-content relative z-[3] flex min-h-[276px] flex-col rounded-[13px] p-6">
                <div className="flex items-center justify-between">
                  <span className="paygrix-moody-icon flex h-12 w-12 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.05] text-cyan-100">
                    <item.icon className="h-5 w-5" />
                  </span>
                  <span className="text-xs tracking-[.2em] text-white/40">{item.number}</span>
                </div>
                <h3 className="mt-9 text-xl font-semibold tracking-tight text-white">{item.title}</h3>
                <p className="mt-3 text-sm leading-6 text-white/65">{item.description}</p>
                <div className="mt-auto flex items-center justify-between pt-7">
                  <span className="text-[9px] font-semibold tracking-[.18em] text-cyan-100/80">{item.detail}</span>
                  <ArrowUpRight className="h-4 w-4 text-white/60 transition group-hover:-translate-y-1 group-hover:translate-x-1 group-hover:text-white" />
                </div>
              </div>
            </Link>
          ))}
        </div>
      </section>

      <section id="networks" className="relative z-10 overflow-hidden border-y border-white/[0.08] bg-white/[0.018]">
        <div className="mx-auto grid max-w-[1440px] gap-14 px-6 py-28 lg:grid-cols-[.8fr_1.2fr] lg:items-center lg:px-12 lg:py-32">
          <div><p className="text-[10px] font-semibold tracking-[.25em] text-cyan-300">CONNECTED BY DESIGN</p><h2 className="mt-5 text-4xl font-semibold leading-tight tracking-[-.05em] sm:text-5xl">Two networks.<br /><span className="text-white/40">One experience.</span></h2><p className="mt-6 max-w-md text-sm leading-7 text-white/50">PayGrix connects selected stablecoin operations across Arc and Base Mainnets, with each product available on its supported network.</p></div>
          {/* From Uiverse.io by monkey_8812 - https://uiverse.io/monkey_8812/curly-moth-56
              MIT License, Copyright (c) monkey_8812 (Monkey Z) */}
          <div className="network-showcase paygrix-uiverse-network-grid grid gap-5 sm:grid-cols-2">
            <div className="paygrix-uiverse-network-card paygrix-uiverse-network-arc">
              <div className="paygrix-uiverse-network-backdrop" aria-hidden="true">
                <div className="paygrix-uiverse-network-backdrop-inner" />
              </div>
              <div className="paygrix-uiverse-network-glass" aria-hidden="true">
                <div className="paygrix-uiverse-network-orb" />
              </div>
              <Image src="/chains/arc.png" alt="Arc network logo" width={104} height={104} className="paygrix-uiverse-network-logo" />
              <div className="paygrix-uiverse-network-content">
                <div className="paygrix-uiverse-network-info">
                  <p className="paygrix-uiverse-network-title">Arc</p>
                  <span className="paygrix-uiverse-network-subtitle">Supported network</span>
                  <p className="paygrix-uiverse-network-services">Payments · Payroll<br />Swap · Bridge</p>
                  <div className="paygrix-uiverse-network-year">Arc Mainnet</div>
                </div>
                <div className="paygrix-uiverse-network-rail">
                  <span>ECOSYSTEM</span>
                  <strong>01</strong>
                  <span>ARC</span>
                  <span className="paygrix-uiverse-network-arrow" aria-hidden="true">
                    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 12 12" width="16" height="16">
                      <path d="M4.646 2.146a.5.5 0 0 0 0 .708L7.793 6 4.646 9.146a.5.5 0 1 0 .708.708l3.5-3.5a.5.5 0 0 0 0-.708l-3.5-3.5a.5.5 0 0 0-.708 0z" fill="currentColor" />
                    </svg>
                  </span>
                </div>
              </div>
            </div>
            <div className="paygrix-uiverse-network-card paygrix-uiverse-network-base">
              <div className="paygrix-uiverse-network-backdrop" aria-hidden="true">
                <div className="paygrix-uiverse-network-backdrop-inner" />
              </div>
              <div className="paygrix-uiverse-network-glass" aria-hidden="true">
                <div className="paygrix-uiverse-network-orb" />
              </div>
              <Image src="/chains/base.png" alt="Base network logo" width={104} height={104} className="paygrix-uiverse-network-logo" />
              <div className="paygrix-uiverse-network-content">
                <div className="paygrix-uiverse-network-info">
                  <p className="paygrix-uiverse-network-title">Base</p>
                  <span className="paygrix-uiverse-network-subtitle">Supported network</span>
                  <p className="paygrix-uiverse-network-services">Swap · Bridge</p>
                  <div className="paygrix-uiverse-network-year">Base Mainnet</div>
                </div>
                <div className="paygrix-uiverse-network-rail">
                  <span>ECOSYSTEM</span>
                  <strong>02</strong>
                  <span>BASE</span>
                  <span className="paygrix-uiverse-network-arrow" aria-hidden="true">
                    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 12 12" width="16" height="16">
                      <path d="M4.646 2.146a.5.5 0 0 0 0 .708L7.793 6 4.646 9.146a.5.5 0 1 0 .708.708l3.5-3.5a.5.5 0 0 0 0-.708l-3.5-3.5a.5.5 0 0 0-.708 0z" fill="currentColor" />
                    </svg>
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="relative z-10 px-6 py-28 lg:px-12 lg:py-36">
        <div className="cinema-cta mx-auto max-w-[1320px] overflow-hidden rounded-[30px] px-8 py-16 text-center sm:px-14 sm:py-24">
          <div className="cta-glow" />
          <p className="relative text-[10px] font-semibold tracking-[.25em] text-cyan-200">YOUR NEXT MOVE STARTS HERE</p>
          <h2 className="relative mx-auto mt-5 max-w-3xl text-4xl font-semibold leading-tight tracking-[-.055em] sm:text-6xl">Move value at the speed of the internet.</h2>
          <p className="relative mx-auto mt-5 max-w-xl text-sm leading-7 text-white/55">Explore a more connected way to manage stablecoin operations.</p>
          <Link href="/dashboard" className="cinema-primary relative mt-9 inline-flex h-13 items-center gap-3 rounded-full px-7 py-4 text-sm font-semibold">Open PayGrix <ArrowRight className="h-4 w-4" /></Link>
          {/* From Uiverse.io by MuhammadHasann - https://uiverse.io/MuhammadHasann/fast-badger-70
              MIT License, Copyright (c) MuhammadHasann (Muhammad Hasan) */}
          <div className="relative mt-12 flex justify-center">
            <div className="paygrix-cta-feature-card">
              <div className="paygrix-cta-feature-border" aria-hidden="true" />
              <div className="paygrix-cta-feature-heading">
                <span className="paygrix-cta-feature-title">One connected workspace</span>
                <p className="paygrix-cta-feature-description">Everything your team needs to move and manage stablecoins across supported networks.</p>
              </div>
              <hr className="paygrix-cta-feature-line" />
              <ul className="paygrix-cta-feature-list">
                <li><span className="paygrix-cta-feature-check"><Check className="h-3 w-3" /></span><span>Stablecoin payments on Arc</span></li>
                <li><span className="paygrix-cta-feature-check"><Check className="h-3 w-3" /></span><span>Contributor payroll</span></li>
                <li><span className="paygrix-cta-feature-check"><Check className="h-3 w-3" /></span><span>Instant stablecoin swaps</span></li>
                <li><span className="paygrix-cta-feature-check"><Check className="h-3 w-3" /></span><span>Cross-chain transfers between Arc and Base</span></li>
                <li><span className="paygrix-cta-feature-check"><Check className="h-3 w-3" /></span><span>Built for Arc + Base Mainnets</span></li>
              </ul>
              <Link href="/dashboard" className="paygrix-cta-feature-button">Explore PayGrix <ArrowRight className="h-4 w-4" /></Link>
            </div>
          </div>
        </div>
      </section>

      <footer className="relative z-10 border-t border-white/[0.08] bg-[#04060d]">
        <div className="mx-auto grid max-w-[1440px] gap-10 px-6 py-12 sm:grid-cols-2 lg:grid-cols-[1.4fr_.7fr_.7fr] lg:px-12">
          <div><Link href="/" className="inline-flex items-center gap-3"><span className="relative h-9 w-9 overflow-hidden rounded-xl border border-white/10 bg-white/[0.06]"><Image src="/paygrid-logo.png" alt="" fill sizes="36px" className="object-contain p-1" /></span><span className="text-lg font-semibold">PayGrix</span></Link><p className="mt-4 max-w-sm text-sm leading-6 text-white/40">Non-custodial stablecoin payments, payroll, swaps and cross-chain transfers across supported networks.</p><div className="mt-5 flex gap-4 text-sm text-white/45"><a href="https://x.com/janmd07" target="_blank" rel="noopener noreferrer" className="hover:text-white">X / Updates</a><a href="https://github.com/janmd07/PayGrix" target="_blank" rel="noopener noreferrer" className="hover:text-white">GitHub</a></div></div>
          <div><p className="text-xs font-semibold tracking-[.18em] text-white/70">PRODUCT</p><ul className="mt-4 flex flex-col items-start gap-3"><li><FooterSettingsButton href="/pay">Pay</FooterSettingsButton></li><li><FooterSettingsButton href="/payroll">Payroll</FooterSettingsButton></li><li><FooterSettingsButton href="/swap">Swap</FooterSettingsButton></li><li><FooterSettingsButton href="/bridge">Bridge</FooterSettingsButton></li><li><FooterSettingsButton href="/lending">Lending</FooterSettingsButton></li></ul></div>
          <div><p className="text-xs font-semibold tracking-[.18em] text-white/70">RESOURCES</p><ul className="mt-4 flex flex-col items-start gap-3"><li><FooterSettingsButton href="https://explorer.arc.io" external>Arc Explorer</FooterSettingsButton></li><li><FooterSettingsButton href="/terms">Terms of Service</FooterSettingsButton></li><li><FooterSettingsButton href="/privacy">Privacy Policy</FooterSettingsButton></li><li><FooterSettingsButton href="/settings">Settings</FooterSettingsButton></li></ul></div>
        </div>
        <div className="mx-auto flex max-w-[1440px] flex-col gap-3 border-t border-white/[0.07] px-6 py-6 text-xs text-white/30 sm:flex-row sm:justify-between lg:px-12"><span>© {new Date().getFullYear()} PayGrix. All rights reserved.</span><span>Built for stablecoin operations.</span></div>
      </footer>
    </main>
  );
}
