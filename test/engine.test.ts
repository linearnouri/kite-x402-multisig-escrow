import assert from "assert";
import { X402MultisigEscrow } from "../src/core/engine";
import { X402PaymentHandler } from "../src/x402/client";
import { X402PaymentRequirement } from "../src/types";

/**
 * End-to-end test suite for `kite-x402-multisig-escrow`.
 *
 * Exercises the core `X402MultisigEscrow` engine together with the
 * `X402PaymentHandler` x402 receipt flow. The suite covers:
 *
 * 1. Operation processing without payment (status transitions to `PENDING`).
 * 2. x402 receipt generation and verification, including rejection of
 *    expired receipts at the expiry boundary and receipts whose amount
 *    does not match the payment requirement.
 * 3. Operation processing with a verified receipt (status transitions to
 *    `VERIFIED`) and aggregate stats accounting.
 *
 * The test runner is intentionally self-contained: it uses a mock private
 * key and a deterministic config so the assertions can run without a live
 * RPC endpoint.
 */
function runTests() {
  console.log("Running test suite for kite-x402-multisig-escrow...");

  // Deterministic test configuration shared by the engine and handler.
  const config = {
    agentId: "test-agent-001",
    accountAddress: "0x1111111111111111111111111111111111111111",
    rpcEndpoint: "https://rpc-testnet.gokite.ai",
    settlementThreshold: 1000000n,
    timeoutMs: 5000,
  };

  const engine = new X402MultisigEscrow(config, "mock-private-key-12345");
  engine.initialize();

  // Test 1: Operation processing without a payment receipt.
  // The operation should be recorded and remain PENDING until verified.
  const op = engine.processOperation({ action: "test_inference", query: "kite-protocol" });
  assert.strictEqual(op.status, "PENDING");
  assert.ok(op.id.startsWith("op_"));

  // Test 2: x402 receipt generation & verification.
  // A freshly generated receipt for a valid requirement must verify.
  const handler = new X402PaymentHandler("test-key", config.accountAddress);
  const requirement: X402PaymentRequirement = {
    scheme: "x402",
    network: "kite-testnet",
    chainId: 2368,
    payee: "0x2222222222222222222222222222222222222222",
    amount: 500000n,
    tokenAddress: "0x0000000000000000000000000000000000000000",
    nonce: "nonce-9988",
    expiry: Date.now() + 60000,
  };

  const receipt = handler.generateReceipt(requirement);
  assert.strictEqual(receipt.payer, config.accountAddress);
  assert.ok(handler.verifyReceipt(receipt, requirement));

  // Test 2b: Expired receipt must be rejected at the expiry boundary.
  // Using `Date.now() - 1` ensures the requirement is expired by exactly
  // one millisecond, guarding against off-by-one expiry comparisons.
  const expiredRequirement: X402PaymentRequirement = {
    ...requirement,
    nonce: "nonce-expired",
    expiry: Date.now() - 1,
  };
  const expiredReceipt = handler.generateReceipt(expiredRequirement);
  assert.strictEqual(
    handler.verifyReceipt(expiredReceipt, expiredRequirement),
    false,
    "expired receipt should not verify",
  );

  // Test 2c: Receipt with mismatched amount must be rejected.
  // Reuse the valid receipt but verify it against a requirement whose
  // amount differs by one base unit to confirm amount binding.
  const tamperedRequirement: X402PaymentRequirement = {
    ...requirement,
    nonce: "nonce-tampered",
    amount: requirement.amount + 1n,
  };
  assert.strictEqual(
    handler.verifyReceipt(receipt, tamperedRequirement),
    false,
    "receipt with mismatched amount should not verify",
  );

  // Test 3: Verified operation processing.
  // Supplying a valid receipt should promote the operation to VERIFIED
  // and be reflected in the engine's aggregate stats.
  const verifiedOp = engine.processOperation({ action: "paid_execution" }, receipt);
  assert.strictEqual(verifiedOp.status, "VERIFIED");

  const stats = engine.getStats();
  assert.strictEqual(stats.totalRecords, 2);
  assert.strictEqual(stats.verifiedCount, 1);

  console.log("✅ All kite-x402-multisig-escrow test assertions passed successfully!");
}

runTests();
