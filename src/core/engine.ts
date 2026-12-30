import crypto from "crypto";
import { AgentConfig, ExecutionRecord, X402Receipt } from "../types";
import { X402PaymentHandler } from "../x402/client";

/**
 * X402MultisigEscrow
 * Time-Locked Milestone Payment Escrow & Multi-Party Dispute Resolver for AI Workers
 *
 * Coordinates escrow operations for an AI agent on the Kite Network (chainId: 2368).
 * Each processed operation is stored in-memory as an {@link ExecutionRecord} keyed by a
 * generated operation id, with a SHA-256 digest of the serialized payload and a status
 * derived from whether an {@link X402Receipt} was supplied.
 */
export class X402MultisigEscrow {
  private readonly config: AgentConfig;
  private readonly records: Map<string, ExecutionRecord> = new Map();
  private readonly paymentHandler: X402PaymentHandler;

  /**
   * Create a new escrow engine bound to an agent configuration.
   *
   * @param config - Agent configuration, including the agent id and account address.
   * @param privateKey - Private key used to construct the underlying {@link X402PaymentHandler}.
   */
  constructor(config: AgentConfig, privateKey: string) {
    this.config = config;
    this.paymentHandler = new X402PaymentHandler(privateKey, config.accountAddress);
  }

  /**
   * Log initialization of the escrow engine for the configured agent.
   *
   * This method performs no state mutation and is safe to call multiple times.
   */
  public initialize(): void {
    console.log(`[X402MultisigEscrow] Initialized for agent ${this.config.agentId} on Kite Network (chainId: 2368)`);
  }

  /**
   * Assert that a value is a non-null, non-array object.
   *
   * @param value - The value to validate.
   * @param message - Error message used when validation fails.
   * @throws {TypeError} If `value` is not a non-null, non-array object.
   */
  private assertPlainObject(value: unknown, message: string): asserts value is Record<string, unknown> {
    if (value === null || value === undefined || typeof value !== "object" || Array.isArray(value)) {
      throw new TypeError(message);
    }
  }

  /**
   * Serialize an operation payload to JSON, converting serialization failures into a TypeError.
   *
   * @param payload - The payload to serialize.
   * @returns The JSON string representation of `payload`.
   * @throws {TypeError} If `payload` cannot be serialized to JSON.
   */
  private serializePayload(payload: Record<string, unknown>): string {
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

    return payloadStr;
  }

  /**
   * Process an operation payload and persist the resulting execution record.
   *
   * The payload is serialized to JSON and hashed with SHA-256 to produce a stable
   * `payloadDigest`. A random operation id (`op_<hex>`) is generated and used to store
   * the record. If a receipt is provided, the record status is `VERIFIED`; otherwise it
   * is `PENDING`.
   *
   * @param payload - Non-null, non-array object describing the operation. Must be JSON-serializable.
   * @param receipt - Optional x402 receipt; when present the record is marked `VERIFIED`.
   * @returns The newly created {@link ExecutionRecord}.
   * @throws {TypeError} If `payload` is not a non-null object, if `receipt` is provided but
   *   is not an object, or if `payload` cannot be serialized to JSON.
   */
  public processOperation(payload: Record<string, unknown>, receipt?: X402Receipt): ExecutionRecord {
    this.assertPlainObject(
      payload,
      "[X402MultisigEscrow] processOperation requires a non-null object payload"
    );

    if (receipt !== undefined) {
      this.assertPlainObject(
        receipt,
        "[X402MultisigEscrow] receipt must be an object when provided"
      );
    }

    const payloadStr = this.serializePayload(payload);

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

  /**
   * Look up a previously processed operation by its generated id.
   *
   * @param id - The operation id (e.g. `op_<hex>`). Empty or non-string values return `undefined`.
   * @returns The matching {@link ExecutionRecord}, or `undefined` if no record exists.
   */
  public getRecord(id: string): ExecutionRecord | undefined {
    if (typeof id !== "string" || id.length === 0) {
      return undefined;
    }
    return this.records.get(id);
  }

  /**
   * Compute aggregate counts across all stored execution records.
   *
   * @returns An object containing `totalRecords` (all stored records) and
   *   `verifiedCount` (records whose status is `VERIFIED`).
   */
  public getStats(): { totalRecords: number; verifiedCount: number } {
    let verified = 0;
    for (const rec of this.records.values()) {
      if (rec.status === "VERIFIED") verified++;
    }
    return { totalRecords: this.records.size, verifiedCount: verified };
  }
}
