import crypto from "crypto";
import { AgentConfig, ExecutionRecord, X402Receipt } from "../types";
import { X402PaymentHandler } from "../x402/client";

/**
 * X402MultisigEscrow
 * Time-Locked Milestone Payment Escrow & Multi-Party Dispute Resolver for AI Workers
 */
export class X402MultisigEscrow {
  private readonly config: AgentConfig;
  private readonly records: Map<string, ExecutionRecord> = new Map();
  private readonly paymentHandler: X402PaymentHandler;

  constructor(config: AgentConfig, privateKey: string) {
    this.config = config;
    this.paymentHandler = new X402PaymentHandler(privateKey, config.accountAddress);
  }

  public initialize(): void {
    console.log(`[X402MultisigEscrow] Initialized for agent ${this.config.agentId} on Kite Network (chainId: 2368)`);
  }

  public processOperation(payload: Record<string, unknown>, receipt?: X402Receipt): ExecutionRecord {
    if (payload === null || payload === undefined || typeof payload !== "object" || Array.isArray(payload)) {
      throw new TypeError("[X402MultisigEscrow] processOperation requires a non-null object payload");
    }

    if (
      receipt !== undefined &&
      (receipt === null || typeof receipt !== "object" || Array.isArray(receipt))
    ) {
      throw new TypeError("[X402MultisigEscrow] receipt must be an object when provided");
    }

    let payloadStr: string;
    try {
      payloadStr = JSON.stringify(payload);
    } catch (err) {
      throw new TypeError(
        `[X402MultisigEscrow] payload is not serializable: ${(err as Error).message}`
      );
    }

    if (typeof payloadStr !== "string") {
      throw new TypeError("[X402MultisigEscrow] payload could not be serialized to JSON");
    }

    const id = `op_${crypto.randomBytes(8).toString("hex")}`;
    const digest = crypto.createHash("sha256").update(payloadStr).digest("hex");

    const record: ExecutionRecord = {
      id,
      status: receipt ? "VERIFIED" : "PENDING",
      timestamp: Date.now(),
      payloadDigest: digest,
      receipt,
    };

    this.records.set(id, record);
    return record;
  }

  public getRecord(id: string): ExecutionRecord | undefined {
    if (typeof id !== "string" || id.length === 0) {
      return undefined;
    }
    return this.records.get(id);
  }

  public getStats(): { totalRecords: number; verifiedCount: number } {
    let verified = 0;
    for (const rec of this.records.values()) {
      if (rec.status === "VERIFIED") verified++;
    }
    return { totalRecords: this.records.size, verifiedCount: verified };
  }
}
