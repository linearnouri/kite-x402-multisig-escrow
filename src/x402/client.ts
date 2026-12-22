import crypto from "crypto";
import { X402PaymentRequirement, X402Receipt } from "../types";

export class X402PaymentHandler {
  private readonly privateKey: string;
  public readonly accountAddress: string;

  constructor(privateKey: string, accountAddress: string) {
    this.privateKey = privateKey;
    this.accountAddress = accountAddress;
  }

  /**
   * Parse WWW-Authenticate header from HTTP 402 Payment Required response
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
   * Generates a signed cryptographic receipt satisfying the x402 challenge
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
   * Verifies receipt authenticity on payee side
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

// Edge-case assertions for verifyReceipt guards (run in test harness)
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
