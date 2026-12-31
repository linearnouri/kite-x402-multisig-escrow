# kite-x402-multisig-escrow

[![KiteAI Ecosystem](https://img.shields.io/badge/Ecosystem-KiteAI-blue.svg)](https://gokite.ai)
[![Protocol](https://img.shields.io/badge/Protocol-x402-purple.svg)](https://x402.org)
[![Network](https://img.shields.io/badge/Network-Kite_Testnet_(2368)-green.svg)](https://rpc-testnet.gokite.ai)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

> Time-Locked Milestone Payment Escrow & Multi-Party Dispute Resolver for AI Workers

---

## 🌟 Overview

**`kite-x402-multisig-escrow`** is an open-source, production-grade protocol component designed for the **KiteAI** autonomous agent economy. Built directly on top of the **HTTP 402 (x402)** micro-settlement standard and Kite Chain (`eip155:2368`), this module provides seamless, cryptographic payment verification, state synchronization, and verifiable computation for decentralized AI agents.

### 🎯 Key Highlights
* **Native x402 Integration**: Out-of-the-box support for RFC-compliant HTTP 402 payment challenges and instantaneous signed receipt generation.
* **Autonomous Agent Readiness**: Designed for unattended AI worker swarms, orchestrators, and automated DeFi / DePIN pipelines.
* **Tamper-Resistant Verification**: Cryptographically anchored digests ensuring data integrity across high-concurrency RPC invocations.
* **Zero External Bloat**: Clean TypeScript architecture with minimal dependencies, optimized for edge nodes and serverless runtimes.

---

## 🏗️ Architecture

```
[ AI Agent Client / Consumer ]
            |
            | 1. HTTP Request (No Payment)
            v
[ X402MultisigEscrow Gateway ]
            |
            | 2. HTTP 402 Payment Required (WWW-Authenticate: x402 ...)
            v
[ Client signs x402 Receipt (Kite Chain) ]
            |
            | 3. Retry with X-Payment-Receipt: <signature>
            v
[ X402MultisigEscrow Verified Execution & State Anchor ]
```

### x402 Handshake, Step by Step

1. **Challenge** — The gateway responds to an unpaid request with `402 Payment Required` and a `WWW-Authenticate: x402 ...` header describing the amount, asset, and settlement address.
2. **Sign** — The client builds a receipt for that challenge and signs it with its Kite Chain key, producing the value sent in `X-Payment-Receipt`.
3. **Verify** — On retry, the gateway validates the signature, checks the receipt against the outstanding challenge (amount, address, nonce, and expiry), and only then executes the operation.
4. **Anchor** — A `payloadDigest` is returned so the caller can independently confirm the executed payload matches what was paid for.

Requests with a missing, malformed, expired, or already-consumed receipt are rejected before any state transition occurs.

---

## 📦 Installation

```bash
# Clone the repository
git clone https://github.com/linearnouri/kite-x402-multisig-escrow.git
cd kite-x402-multisig-escrow

# Install dependencies
npm install
```

---

## 🚀 Quick Start

```typescript
import { X402MultisigEscrow, X402PaymentHandler } from "@linearnouri/kite-x402-multisig-escrow";

// 1. Configure the Agent
const config = {
  agentId: "agent-alpha-01",
  accountAddress: "0xYourKiteAddress...",
  rpcEndpoint: "https://rpc-testnet.gokite.ai",
  settlementThreshold: 1000000n,
  timeoutMs: 5000,
};

// 2. Initialize the Engine
const engine = new X402MultisigEscrow(config, process.env.AGENT_PRIVATE_KEY!);
engine.initialize();

// 3. Process an autonomous task
const result = engine.processOperation({
  action: "agent_inference",
  parameters: { model: "deepseek-r1", context_window: 8192 }
});

console.log("Execution Digest:", result.payloadDigest);
```

### Configuration Reference

| Field | Type | Description |
| --- | --- | --- |
| `agentId` | `string` | Stable identifier for this worker; used to scope receipts and escrow state. |
| `accountAddress` | `string` | Kite Chain address that receives settlements and signs receipts. |
| `rpcEndpoint` | `string` | JSON-RPC URL for the target network (`https://rpc-testnet.gokite.ai` for testnet `2368`). |
| `settlementThreshold` | `bigint` | Minimum amount (in base units) that must be escrowed before a milestone can be released. |
| `timeoutMs` | `number` | Upper bound on how long a single operation may remain pending before it is abandoned. |

The private key passed as the second constructor argument must belong to `accountAddress`; mismatches are rejected during `initialize()`.

### Verifying a Receipt Manually

```typescript
import { X402PaymentHandler } from "@linearnouri/kite-x402-multisig-escrow";

const handler = new X402PaymentHandler(config);

// Re-check a receipt before trusting a downstream digest.
const verified = await handler.verifyReceipt(
  request.headers["x-payment-receipt"],
  config.accountAddress
);

if (!verified.ok) {
  throw new Error(`Receipt rejected: ${verified.reason}`);
}
```

---

## 🧪 Testing

Run the included unit test suite:

```bash
npx ts-node test/engine.test.ts
```

All core state transitions and x402 payment handshakes are fully covered with deterministic assertions.

---

## 📄 License

This project is licensed under the **MIT License** - see the [LICENSE](LICENSE) file for details. Built with ❤️ for the KiteAI Autonomous Economy.
