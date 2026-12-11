# PayGrix

PayGrix is a non-custodial stablecoin workspace for payments, payroll, swaps, and cross-chain transfers across supported networks.

The production experience supports **Arc Mainnet** and **Base Mainnet**. Network-specific features are shown in the app according to their supported network.

## Supported Networks

| Network | Environment | Supported operations |
| --- | --- | --- |
| Arc | Mainnet | Payments, payroll, swaps, and bridge |
| Base | Mainnet | Swaps and bridge |

## Technology Stack

- Next.js 15 (App Router)
- TypeScript
- Tailwind CSS
- wagmi
- viem
- Supabase

## Getting Started

Install dependencies:

```bash
npm install
```

Start the local development server:

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

Configure the environment variables required by the features you are working on using the project's environment example files and deployment configuration. Never commit private keys, API secrets, or wallet credentials.

## Production Network Configuration

PayGrix's production network integrations target:

- **Arc Mainnet**
- **Base Mainnet**

Use the network configuration and contract addresses maintained by the application. Do not substitute test-network RPC endpoints or contract addresses in production configuration.

## Smart Contracts and Integrations

PayGrix integrates with the supported network infrastructure for stablecoin operations. Before deploying or changing a contract integration:

1. Confirm the target network and chain ID against the official network documentation.
2. Verify contract addresses and token addresses from trusted project configuration.
3. Run the relevant tests and review the transaction flow before production use.

## Security

- PayGrix follows a non-custodial approach.
- Never share or commit wallet private keys, seed phrases, or production secrets.
- Treat transaction hashes and public wallet addresses as public information.
- Verify the destination network, token, amount, and recipient before submitting a transaction.
