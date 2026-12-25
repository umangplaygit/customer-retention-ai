import { ChildProcessWithoutNullStreams, spawn } from "child_process";
import fs from "fs";
import readline from "readline";
import { CONFIG } from "./config";

interface PendingRequest {
  resolve: (value: unknown) => void;
  reject: (err: Error) => void;
  timer: NodeJS.Timeout;
}

export interface PredictionResult {
  churn_probability: number;
  churn_probability_pct: number;
  churn_prediction: "Churned" | "Retained";
  risk_tier: "Low" | "Medium" | "High";
  risk_label: string;
  recommended_action: string;
  risk_drivers: Array<{ factor: string; impact: string; detail: string }>;
  model_version: string;
  latency_ms: number;
}

export interface BatchPredictionResult {
  summary: {
    row_count: number;
    duplicate_ids: number;
    missing_values: number;
    blank_total_charges_cleaned: number;
    avg_monthly_charges: number;
    high_risk_mrr: number;
    churn_distribution: {
      churned: number;
      retained: number;
      churn_rate_pct: number;
    } | null;
    risk_tiers: { High: number; Medium: number; Low: number };
    latency_ms: number;
  };
  scored_rows: Array<{
    customerID: string;
    Contract: string;
    tenure: number;
    MonthlyCharges: number;
    TotalCharges: number;
    PaymentMethod: string;
    TechSupport: string;
    churn_probability: number;
    churn_probability_pct: number;
    churn_prediction: string;
    risk_tier: "Low" | "Medium" | "High";
    risk_label: string;
    recommended_action: string;
  }>;
}

class MLClient {
  private proc: ChildProcessWithoutNullStreams | null = null;
  private ready = false;
  private readyPromise: Promise<void> | null = null;
  private reqCounter = 0;
  private pending = new Map<number, PendingRequest>();

  public isModelArtifactPresent(): boolean {
    return fs.existsSync(CONFIG.MODEL_PATH);
  }

  public isWorkerReady(): boolean {
    return this.ready && this.proc !== null && !this.proc.killed;
  }

  public async ensureWorker(): Promise<void> {
    if (this.isWorkerReady()) return;
    if (this.readyPromise) return this.readyPromise;

    this.readyPromise = new Promise<void>((resolve, reject) => {
      if (!this.isModelArtifactPresent()) {
        this.readyPromise = null;
        return reject(new Error(`Model artifact missing at ${CONFIG.MODEL_PATH}`));
      }

      const child = spawn(CONFIG.PYTHON_BIN, [CONFIG.PREDICT_SCRIPT, "--server", "--model", CONFIG.MODEL_PATH], {
        stdio: ["pipe", "pipe", "pipe"],
      });
      this.proc = child;
      this.ready = false;

      let settled = false;
      const rl = readline.createInterface({ input: child.stdout });

      rl.on("line", (line) => {
        if (!line.trim()) return;
        try {
          const msg = JSON.parse(line);
          if (!settled && msg.ready) {
            settled = true;
            this.ready = true;
            this.readyPromise = null;
            resolve();
            return;
          }
          const reqId = Number(msg.id);
          const pendingReq = this.pending.get(reqId);
          if (pendingReq) {
            clearTimeout(pendingReq.timer);
            this.pending.delete(reqId);
            if (msg.ok) {
              pendingReq.resolve(msg.result);
            } else {
              pendingReq.reject(new Error(msg.error || "Python ML inference failed"));
            }
          }
        } catch (err) {
          console.error("Failed to parse Python worker message:", line, err);
        }
      });

      child.stderr.on("data", (chunk) => {
        console.error(`[ml-worker stderr] ${chunk.toString().trim()}`);
      });

      child.on("exit", (code) => {
        this.ready = false;
        this.proc = null;
        this.readyPromise = null;
        for (const [, p] of this.pending) {
          clearTimeout(p.timer);
          p.reject(new Error(`Python ML worker exited unexpectedly (code ${code})`));
        }
        this.pending.clear();
        if (!settled) {
          settled = true;
          reject(new Error(`Python ML worker failed to start (code ${code})`));
        }
      });
    });

    return this.readyPromise;
  }

  private async sendRequest<T>(payload: Record<string, unknown>, timeoutMs = 30000): Promise<T> {
    await this.ensureWorker();
    if (!this.proc) throw new Error("Python ML worker unavailable");

    const id = ++this.reqCounter;
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error("ML inference request timed out"));
      }, timeoutMs);

      this.pending.set(id, {
        resolve: (val) => resolve(val as T),
        reject,
        timer,
      });

      this.proc!.stdin.write(JSON.stringify({ id, ...payload }) + "\n");
    });
  }

  public async predictSingle(payload: Record<string, unknown>): Promise<PredictionResult> {
    return this.sendRequest<PredictionResult>({ mode: "predict", payload }, 10000);
  }

  public async predictBatch(csvPath: string): Promise<BatchPredictionResult> {
    return this.sendRequest<BatchPredictionResult>({ mode: "batch", csv_path: csvPath }, 60000);
  }

  public shutdown(): void {
    if (this.proc && !this.proc.killed) {
      this.proc.kill();
    }
  }
}

export const mlClient = new MLClient();
