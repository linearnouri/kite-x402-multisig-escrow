/**
 * Core Type Definitions for kite-x402-multisig-escrow
 * Compatible with KiteAI x402 Protocol Specifications (eip155:2368)
 */

export interface X402PaymentRequirement {
  scheme: "x402";
  network: "kite-testnet" | "kite-mainnet";
  chainId: number; // 2368 for Kite Testnet
  payee: string;
  amount: bigint;
  tokenAddress: string;
  nonce: string;
  expiry: number;
}

export interface X402Receipt {
  receiptId: string;
  payer: string;
  payee: string;
  amount: bigint;
  signature: string;
  timestamp: number;
  blockNumber?: number;
}

export interface AgentConfig {
  agentId: string;
  accountAddress: string;
  rpcEndpoint: string;
  settlementThreshold: bigint;
  timeoutMs: number;
}

export interface ExecutionRecord {
  id: string;
  status: "PENDING" | "VERIFIED" | "FAILED";
  timestamp: number;
  payloadDigest: string;
  receipt?: X402Receipt;
}

function hasNonce(nonce: string): boolean {
  return typeof nonce === "string" && nonce.trim().length > 0;
}

function assertValidExpiry(expiry: number, nowSeconds: number): void {
  if (!Number.isInteger(expiry) || expiry <= 0) {
    throw new Error(
      `Invalid X402 payment expiry: expected positive integer seconds, got ${expiry}`
    );
  }

  if (expiry <= nowSeconds) {
    throw new Error(
      `X402 payment requirement expired at ${expiry} (now=${nowSeconds})`
    );
  }
}

/**
 * Runtime guard for X402 payment requirements.
 *
 * Rejects malformed or expired requirements before they are forwarded to the
 * settlement layer. `expiry` is expected to be a Unix timestamp in seconds.
 */
export function assertValidPaymentRequirement(
  req: X402PaymentRequirement,
  nowSeconds: number = Math.floor(Date.now() / 1000)
): void {
  assertValidExpiry(req.expiry, nowSeconds);

  if (req.amount <= 0n) {
    throw new Error(`Invalid X402 payment amount: ${req.amount.toString()}`);
  }

  if (!hasNonce(req.nonce)) {
    throw new Error("X402 payment requirement is missing a nonce");
  }
}

/**
 * Edge-case assertions for the X402 payment requirement guard.
 *
 * These run as lightweight self-checks so regressions in the validation
 * boundary (expiry, amount, nonce) fail fast without a full test harness.
 */
function assertPaymentRequirementEdgeCases(): void {
  const now = 1_700_000_000;
  const base: X402PaymentRequirement = {
    scheme: "x402",
    network: "kite-testnet",
    chainId: 2368,
    payee: "0x0000000000000000000000000000000000000001",
    amount: 1_000n,
    tokenAddress: "0x0000000000000000000000000000000000000002",
    nonce: "nonce-1",
    expiry: now + 60,
  };

  const expectThrow = (label: string, fn: () => void): void => {
    try {
      fn();
    } catch {
      return;
    }
    throw new Error(`Expected assertion to throw: ${label}`);
  };

  // Valid requirement must pass.
  assertValidPaymentRequirement(base, now);

  // Expired requirement (expiry equal to now) must be rejected.
  expectThrow("expired requirement", () =>
    assertValidPaymentRequirement({ ...base, expiry: now }, now)
  );

  // Non-integer expiry must be rejected.
  expectThrow("non-integer expiry", () =>
    assertValidPaymentRequirement({ ...base, expiry: now + 1.5 }, now)
  );

  // Zero amount must be rejected.
  expectThrow("zero amount", () =>
    assertValidPaymentRequirement({ ...base, amount: 0n }, now)
  );

  // Whitespace-only nonce must be rejected.
  expectThrow("blank nonce", () =>
    assertValidPaymentRequirement({ ...base, nonce: "   " }, now)
  );
}

assertPaymentRequirementEdgeCases();
