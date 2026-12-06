import Link from "next/link";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Terms of Service | PayGrix",
  description: "Terms governing access to and use of PayGrix.",
};

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className="space-y-3">
    <h2 className="text-lg font-semibold text-white">{title}</h2>
    <div className="space-y-2 text-sm leading-7 text-slate-300">{children}</div>
  </section>
);

export default function TermsPage() {
  return (
    <main className="min-h-screen bg-[#020617] text-white">
      <div className="mx-auto max-w-4xl px-5 py-16 sm:px-8">
        <Link href="/" className="text-sm text-blue-400 hover:text-blue-300">← Back to PayGrix</Link>
        <header className="mt-8 border-b border-slate-800 pb-8">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-blue-400">PayGrix</p>
          <h1 className="mt-3 text-4xl font-bold tracking-tight">Terms of Service</h1>
          <p className="mt-3 text-sm text-slate-400">Last updated: December 6, 2026</p>
          <p className="mt-5 text-sm leading-7 text-slate-300">These terms describe the conditions for accessing and using the PayGrix website and its blockchain-related tools. PayGrix is an independent individual-founder project and is not presented as a registered company or financial institution.</p>
        </header>

        <div className="mt-10 space-y-9">
          <Section title="1. Acceptance and eligibility">
            <p>By accessing or using PayGrix, you agree to these Terms. If you do not agree, do not use the services. You are responsible for ensuring that your use is lawful in your location and that you are legally permitted to interact with the relevant digital assets and blockchain networks.</p>
          </Section>
          <Section title="2. Description of services">
            <p>PayGrix provides interfaces and software tools for supported blockchain activities, which may include payments, contributor payroll, token swaps, cross-chain transfers, and lending-related functionality. Features, supported networks, tokens, and availability may change. A feature being visible in the interface does not mean that it is active, available on Mainnet, or suitable for every user.</p>
            <p>Pay and Payroll currently support Arc Mainnet. Swap and Bridge are designed for supported Mainnet networks, including Arc and Base where enabled. Lending is currently a paused Testnet feature and must not be treated as a live Mainnet lending service.</p>
          </Section>
          <Section title="3. Non-custodial use and wallet responsibility">
            <p>PayGrix is designed to be non-custodial. Users connect their own wallets and remain responsible for their private keys, seed phrases, wallet security, transaction review, and transaction authorization. PayGrix does not ask you to disclose your seed phrase or private keys.</p>
            <p>Blockchain transactions are generally irreversible once confirmed. Check the network, recipient, token, amount, contract details, and fees before signing. A transaction is submitted only when you authorize it through your wallet.</p>
          </Section>
          <Section title="4. Third-party networks and protocols">
            <p>PayGrix may interact with independent blockchain networks, smart contracts, bridges, decentralized exchanges, liquidity pools, wallet providers, RPC services, and other third-party infrastructure. These services are not controlled by PayGrix and may be unavailable, changed, exploited, congested, or discontinued.</p>
            <p>You are responsible for understanding the risks and terms associated with each third-party protocol and network you choose to use.</p>
          </Section>
          <Section title="5. Digital asset and transaction risks">
            <p>Digital assets and blockchain applications involve substantial risks, including price volatility, slippage, insufficient liquidity, smart-contract vulnerabilities, bridge failures, network outages, congestion, validator or sequencer issues, incorrect addresses, and loss of funds. Estimated quotes may change before execution and are not guaranteed execution prices.</p>
            <p>PayGrix does not guarantee transaction confirmation, asset value, liquidity, uninterrupted access, or recovery of assets sent to an incorrect address or affected by a third-party failure.</p>
          </Section>
          <Section title="6. Fees, approvals, and failed transactions">
            <p>Network gas fees and third-party protocol fees may apply. Wallet approvals may authorize a smart contract to access specified tokens; review approval amounts and contract addresses carefully. A failed or reverted transaction may still consume network fees. Any fee or quote displayed by the interface is informational and may change before confirmation.</p>
          </Section>
          <Section title="7. Payroll and payment tools">
            <p>You are responsible for verifying contributor or recipient wallet addresses, payment amounts, token selections, and payment schedules before authorizing a payment or payroll batch. You are also responsible for obtaining any required consent and meeting your own tax, employment, sanctions, and reporting obligations.</p>
          </Section>
          <Section title="8. Lending feature status">
            <p>The PayGrix Lending feature is currently paused and remains a Testnet feature. It is not being offered as an active Mainnet lending service. Do not deposit assets or rely on the Lending interface as a live financial product unless a future release expressly announces its availability and applicable terms.</p>
          </Section>
          <Section title="9. Prohibited use">
            <p>You may not use PayGrix to violate applicable law, facilitate fraud or money laundering, evade sanctions, exploit or disrupt the service, interfere with other users, or attempt unauthorized access to systems, wallets, or smart contracts.</p>
          </Section>
          <Section title="10. Availability and changes">
            <p>PayGrix is provided on an evolving, experimental basis. Features may be modified, suspended, or removed without notice. We may update these Terms by publishing a revised version on this page. The updated date above indicates the latest revision.</p>
          </Section>
          <Section title="11. Disclaimer and limitation">
            <p>To the maximum extent permitted by applicable law, PayGrix is provided “as is” and “as available”, without warranties of any kind. Nothing on PayGrix is financial, investment, legal, tax, or other professional advice, and no fiduciary, advisory, or brokerage relationship is created by using the interface.</p>
            <p>To the maximum extent permitted by law, the project operator will not be liable for indirect, incidental, special, consequential, or punitive losses, loss of profits, loss of data, or digital-asset losses arising from use of the service, third-party protocols, blockchain networks, or user error. Nothing in these Terms excludes liability that cannot legally be excluded.</p>
          </Section>
          <Section title="12. Contact">
            <p>Questions about these Terms can be sent to <a className="text-blue-400 hover:text-blue-300" href="mailto:jan@paygrix.xyz">jan@paygrix.xyz</a>.</p>
          </Section>
        </div>

        <footer className="mt-14 border-t border-slate-800 pt-6 text-sm text-slate-500">
          <Link href="/privacy" className="text-blue-400 hover:text-blue-300">Privacy Policy</Link>
          <span className="mx-3">·</span>
          <Link href="/" className="hover:text-white">PayGrix Home</Link>
        </footer>
      </div>
    </main>
  );
}
