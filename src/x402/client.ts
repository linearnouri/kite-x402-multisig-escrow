import crypto from "crypto";
import { X402PaymentRequirement, X402Receipt } from "../types";

/**
 * Client-side helper for the x402 payment flow.
 *
 * Responsibilities:
 *  - Parse a `WWW-Authenticate` challenge returned with an HTTP 402 response.
 *  - Produce a signed receipt that satisfies the challenge.
 *  - Verify a receipt against the original challenge on the payee side.
 */
export class X402PaymentHandler {
  private readonly privateKey: string;
  public readonly accountAddress: string;

  /**
   * @param privateKey Shared secret used as the HMAC-SHA256 key when signing receipts.
   * @param accountAddress Payer address recorded on generated receipts.
   */
  constructor(privateKey: string, accountAddress: string) {
    this.privateKey = privateKey;
    this.accountAddress = accountAddress;
  }

  /**
   * Parse a `WWW-Authenticate` header from an HTTP 402 Payment Required response.
   *
   * The header is expected to be a comma-separated list of `key=value` pairs,
   * for example: `payee=0xabc, amount=100, token=0xdef, nonce=n1, expiry=1700000000000`.
   * Surrounding quotes on values are stripped. Recognized keys are `payee`,
   * `amount`, `token`, `nonce`, and `expiry`; `amount` is parsed as a `BigInt`
   * and `expiry` as a base-10 integer timestamp (milliseconds since epoch).
   *
   * Defaults of `scheme: "x402"`, `chainId: 2368`, and `network: "kite-testnet"`
   * are applied; any key not present in the header is left undefined on the result.
   *
   * @param headerValue Raw value of the `WWW-Authenticate` header.
   * @returns A partially populated {@link X402PaymentRequirement}.
   */
  public parseChallenge(headerValue: string): X402PaymentRequirement {
    const parts = headerValue.split(",").map((s) => s.trim());
    const result: Partial<X402PaymentRequirement> = {
      scheme: "x402",
      chainId: 2368,
      network: "kite-testnet",
    };

    for (const part of parts) {
      const [key, val] = part.split("=").map((v) => v.trim().replace(/^"|"$/g, ""));
      if (key === "payee") result.payee = val;
      if (key === "amount") result.amount = BigInt(val);
      if (key === "token") result.tokenAddress = val;
      if (key === "nonce") result.nonce = val;
      if (key === "expiry") result.expiry = parseInt(val, 10);
    }

    return result as X402PaymentRequirement;
  }

  /**
   * Generate a signed cryptographic receipt satisfying the x402 challenge.
   *
   * A random `receiptId` is minted and the signature is an HMAC-SHA256 over
   * `${receiptId}:${accountAddress}:${payee}:${amount}:${nonce}:${timestamp}`
   * keyed with the handler's private key.
   *
   * @param req Challenge requirement the receipt is intended to satisfy.
   * @returns A receipt containing the payer, payee, amount, signature, and timestamp.
   */
  public generateReceipt(req: X402PaymentRequirement): X402Receipt {
    const receiptId = `rcpt_${crypto.randomBytes(12).toString("hex")}`;
    const timestamp = Date.now();
    const digestPayload = `${receiptId}:${this.accountAddress}:${req.payee}:${req.amount}:${req.nonce}:${timestamp}`;
    const signature = crypto.createHmac("sha256", this.privateKey).update(digestPayload).digest("hex");

    return {
      receiptId,
      payer: this.accountAddress,
      payee: req.payee,
      amount: req.amount,
      signature,
      timestamp,
    };
  }

  /**
   * Verify receipt authenticity on the payee side.
   *
   * Performs structural and policy checks only: both arguments must be present,
   * the receipt payee must match the requirement payee (case-insensitive), the
   * receipt amount must cover the required amount, the requirement must carry a
   * finite expiry that has not passed, and a non-empty signature must be present.
   * This method does not recompute the HMAC signature; callers that need
   * cryptographic verification should validate the signature separately.
   *
   * @param receipt Receipt produced by {@link generateReceipt}.
   * @param req Challenge requirement the receipt is being checked against.
   * @returns `true` when all guards pass, otherwise `false`.
   */
  public verifyReceipt(receipt: X402Receipt, req: X402PaymentRequirement): boolean {
    if (!receipt || !req) return false;
    if (!receipt.payee || !req.payee) return false;
    if (typeof req.amount !== "bigint") return false;
    if (!Number.isFinite(req.expiry)) return false;
    if (receipt.payee.toLowerCase() !== req.payee.toLowerCase()) return false;
    if (receipt.amount < req.amount) return false;
    if (Date.now() > req.expiry) return false;
    return Boolean(receipt.signature && receipt.signature.length > 0);
  }
}

/**
 * Edge-case assertions for `verifyReceipt` guards (run in test harness).
 *
 * Covers the happy path plus payee mismatch, underpayment, expired challenge,
 * and a non-finite (`NaN`) expiry. Throws on the first failed expectation.
 */
export function assertVerifyReceiptEdgeCases(): void {
  const handler = new X402PaymentHandler("test-key", "0xPayer");
  const baseReq: X402PaymentRequirement = {
    scheme: "x402",
    chainId: 2368,
    network: "kite-testnet",
    payee: "0xPayee",
    amount: 100n,
    tokenAddress: "0xToken",
    nonce: "n1",
    expiry: Date.now() + 60_000,
  };
  const validReceipt = handler.generateReceipt(baseReq);

  if (!handler.verifyReceipt(validReceipt, baseReq)) {
    throw new Error("expected valid receipt to verify");
  }
  if (handler.verifyReceipt(validReceipt, { ...baseReq, payee: "0xOther" })) {
    throw new Error("expected payee mismatch to fail");
  }
  if (handler.verifyReceipt(validReceipt, { ...baseReq, amount: 101n })) {
    throw new Error("expected underpayment to fail");
  }
  if (handler.verifyReceipt(validReceipt, { ...baseReq, expiry: Date.now() - 1 })) {
    throw new Error("expected expired challenge to fail");
  }
  if (handler.verifyReceipt(validReceipt, { ...baseReq, expiry: Number.NaN })) {
    throw new Error("expected NaN expiry to fail");
  }
}
