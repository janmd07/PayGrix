import Link from "next/link";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Privacy Policy | PayGrix",
  description: "How information may be handled when you use PayGrix.",
};

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className="space-y-3">
    <h2 className="text-lg font-semibold text-white">{title}</h2>
    <div className="space-y-2 text-sm leading-7 text-slate-300">{children}</div>
  </section>
);

export default function PrivacyPage() {
  return (
    <main className="min-h-screen bg-[#020617] text-white">
      <div className="mx-auto max-w-4xl px-5 py-16 sm:px-8">
        <Link href="/" className="text-sm text-blue-400 hover:text-blue-300">← Back to PayGrix</Link>
        <header className="mt-8 border-b border-slate-800 pb-8">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-blue-400">PayGrix</p>
          <h1 className="mt-3 text-4xl font-bold tracking-tight">Privacy Policy</h1>
          <p className="mt-3 text-sm text-slate-400">Last updated: December 6, 2026</p>
          <p className="mt-5 text-sm leading-7 text-slate-300">This page explains, at a high level, how information may be handled when you visit or use PayGrix. PayGrix is an independent individual-founder project. The actual information processed can depend on the features and third-party services you choose to use.</p>
        </header>

        <div className="mt-10 space-y-9">
          <Section title="1. Information that may be processed">
            <p><strong className="text-white">Wallet and public blockchain information:</strong> When you connect a wallet or submit a transaction, the interface and relevant network infrastructure may process your public wallet address, selected network, transaction hash, token and amount details, and other information that is publicly visible on the blockchain.</p>
            <p><strong className="text-white">Technical and usage information:</strong> The website or its infrastructure providers may process technical information such as IP address, browser and device details, approximate location derived from network information, timestamps, diagnostic logs, and pages or features requested. The exact data depends on the hosting, analytics, RPC, and other providers in use.</p>
            <p><strong className="text-white">Messages:</strong> If you contact PayGrix by email, the content and contact details you provide may be processed to respond to you.</p>
          </Section>
          <Section title="2. How information may be used">
            <p>Information may be used to operate and maintain the interface, connect to blockchain networks, display balances and transaction status, provide requested features, diagnose errors, protect the service, understand basic usage, and respond to enquiries.</p>
          </Section>
          <Section title="3. Wallets and private keys">
            <p>PayGrix is designed to be non-custodial. Wallet connection does not require you to provide your seed phrase or private keys to PayGrix. Wallet authentication and transaction signing are handled through your chosen wallet provider. Never share your recovery phrase or private keys with anyone.</p>
          </Section>
          <Section title="4. Blockchain transparency">
            <p>Public blockchain transactions and wallet addresses are generally visible to anyone using the relevant block explorer. Information written to a public blockchain cannot ordinarily be changed or deleted by PayGrix. Do not assume that blockchain activity is private.</p>
          </Section>
          <Section title="5. Service providers and third parties">
            <p>PayGrix may rely on third-party infrastructure such as website hosting, analytics, wallet software, RPC providers, block explorers, blockchain networks, decentralized protocols, and bridge or exchange services. Those providers may process information under their own terms and privacy policies. PayGrix does not control their independent privacy practices.</p>
          </Section>
          <Section title="6. Cookies and analytics">
            <p>The website or its providers may use cookies, local storage, or similar technologies for essential functionality, preferences, diagnostics, or analytics. Browser settings may allow you to limit some technologies, but doing so can affect website functionality. The specific technologies in use may change as the project evolves.</p>
          </Section>
          <Section title="7. Data retention and security">
            <p>Information may be retained for as long as reasonably necessary for the purposes described in this Policy, including service operation, security, troubleshooting, and responding to requests. No internet-connected system is completely secure. You are responsible for securing your wallet, device, and account credentials used with third-party services.</p>
          </Section>
          <Section title="8. Your choices and requests">
            <p>You can disconnect your wallet, stop using the website, adjust browser storage and cookie settings, and contact PayGrix with privacy questions or requests. Public blockchain records cannot ordinarily be erased or modified by PayGrix. Some information may also remain with third-party providers under their own policies.</p>
          </Section>
          <Section title="9. Children">
            <p>PayGrix is not intended for children who are not legally permitted to use the relevant digital-asset services in their jurisdiction. Do not use the service if you are not legally eligible to do so.</p>
          </Section>
          <Section title="10. Changes to this Policy">
            <p>This Policy may be updated as the project and its service providers evolve. The revised version will be published on this page with an updated date.</p>
          </Section>
          <Section title="11. Contact">
            <p>For privacy questions, contact <a className="text-blue-400 hover:text-blue-300" href="mailto:jan@paygrix.xyz">jan@paygrix.xyz</a>.</p>
          </Section>
        </div>

        <footer className="mt-14 border-t border-slate-800 pt-6 text-sm text-slate-500">
          <Link href="/terms" className="text-blue-400 hover:text-blue-300">Terms of Service</Link>
          <span className="mx-3">·</span>
          <Link href="/" className="hover:text-white">PayGrix Home</Link>
        </footer>
      </div>
    </main>
  );
}
