import fs from "fs";
import os from "os";
import path from "path";
import cors from "cors";
import { parse } from "csv-parse/sync";
import { stringify } from "csv-stringify/sync";
import express, { NextFunction, Request, Response } from "express";
import multer from "multer";
import { getAnalyticsSummary } from "./analytics";
import { CONFIG } from "./config";
import { mlClient } from "./mlClient";
import { REQUIRED_CSV_COLUMNS, predictRequestSchema } from "./validation";

const app = express();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
});

app.use(cors());
app.use(express.json({ limit: "2mb" }));

// Minimal non-PII operational logging
app.use((req, res, next) => {
  const start = Date.now();
  res.on("finish", () => {
    const ms = Date.now() - start;
    if (CONFIG.LOG_LEVEL !== "silent") {
      console.log(`${new Date().toISOString()} ${req.method} ${req.path} -> ${res.statusCode} (${ms}ms)`);
    }
  });
  next();
});

// GET /api/v1/health
app.get("/api/v1/health", (_req: Request, res: Response) => {
  const modelLoaded = mlClient.isModelArtifactPresent();
  res.status(modelLoaded ? 200 : 503).json({
    status: modelLoaded ? "ok" : "degraded",
    model_loaded: modelLoaded,
    worker_ready: mlClient.isWorkerReady(),
    version: CONFIG.MODEL_VERSION,
    uptime_seconds: Math.round(process.uptime()),
  });
});

// GET /api/v1/analytics/summary
app.get("/api/v1/analytics/summary", (_req: Request, res: Response, next: NextFunction) => {
  try {
    const summary = getAnalyticsSummary();
    res.json(summary);
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/dataset/sample — returns full dataset CSV or first N rows
app.get("/api/v1/dataset/sample", (req: Request, res: Response, next: NextFunction) => {
  try {
    const raw = fs.readFileSync(CONFIG.DATA_PATH, "utf-8");
    const limitParam = req.query.rows ? Number(req.query.rows) : 0;
    if (limitParam > 0 && Number.isFinite(limitParam)) {
      const lines = raw.split(/\r?\n/);
      const slice = lines.slice(0, Math.min(limitParam + 1, lines.length)).join("\n");
      res.setHeader("Content-Type", "text/csv");
      res.setHeader("Content-Disposition", `attachment; filename="customer_churn_sample_${limitParam}.csv"`);
      return res.send(slice);
    }
    res.setHeader("Content-Type", "text/csv");
    res.setHeader("Content-Disposition", 'attachment; filename="customer_churn.csv"');
    res.send(raw);
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/predict — single customer risk scoring
app.post("/api/v1/predict", async (req: Request, res: Response, next: NextFunction) => {
  const apiStart = performance.now();
  try {
    const parsed = predictRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(422).json({
        error: "Validation failed",
        details: parsed.error.issues.map((issue) => ({
          field: issue.path.join("."),
          message: issue.message,
        })),
      });
    }

    const result = await mlClient.predictSingle(parsed.data as Record<string, unknown>);
    const totalLatencyMs = Number((performance.now() - apiStart).toFixed(2));
    res.status(200).json({
      ...result,
      api_latency_ms: totalLatencyMs,
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/predict/batch — CSV batch scoring & profiling
app.post(
  "/api/v1/predict/batch",
  upload.single("file"),
  async (req: Request, res: Response, next: NextFunction) => {
    let tempFilePath: string | null = null;
    try {
      let csvBuffer: Buffer | null = null;
      if (req.file && req.file.buffer) {
        csvBuffer = req.file.buffer;
      } else if (typeof req.body?.csv === "string" && req.body.csv.trim().length > 0) {
        csvBuffer = Buffer.from(req.body.csv, "utf-8");
      }

      if (!csvBuffer || csvBuffer.length === 0) {
        return res.status(422).json({
          error: "Validation failed",
          details: [{ field: "file", message: "Please upload a non-empty CSV file in the 'file' field." }],
        });
      }

      const csvText = csvBuffer.toString("utf-8");
      let headerRows: string[][] = [];
      try {
        headerRows = parse(csvText, { to_line: 1, relax_quotes: true }) as string[][];
      } catch {
        return res.status(400).json({ error: "Invalid CSV syntax. Unable to parse uploaded file." });
      }

      if (headerRows.length === 0 || headerRows[0].length === 0) {
        return res.status(422).json({ error: "Uploaded CSV has no header row." });
      }

      const headers = headerRows[0].map((h) => h.trim());
      const missingCols = REQUIRED_CSV_COLUMNS.filter((col) => !headers.includes(col));
      if (missingCols.length > 0) {
        return res.status(422).json({
          error: "Schema validation failed",
          details: missingCols.map((col) => ({
            field: col,
            message: `Missing required CSV column: ${col}`,
          })),
        });
      }

      tempFilePath = path.join(os.tmpdir(), `churn_batch_${Date.now()}_${Math.random().toString(36).slice(2)}.csv`);
      fs.writeFileSync(tempFilePath, csvBuffer);

      const batchResult = await mlClient.predictBatch(tempFilePath);

      const csvExport = stringify(
        batchResult.scored_rows.map((r) => ({
          customerID: r.customerID,
          Contract: r.Contract,
          tenure: r.tenure,
          MonthlyCharges: r.MonthlyCharges,
          TotalCharges: r.TotalCharges,
          PaymentMethod: r.PaymentMethod,
          TechSupport: r.TechSupport,
          churn_probability_pct: r.churn_probability_pct,
          churn_prediction: r.churn_prediction,
          risk_tier: r.risk_tier,
          recommended_action: r.recommended_action,
        })),
        { header: true }
      );

      if (req.query.format === "csv") {
        res.setHeader("Content-Type", "text/csv");
        res.setHeader("Content-Disposition", 'attachment; filename="prioritized_churn_scores.csv"');
        return res.status(200).send(csvExport);
      }

      // Limit inline preview payload to 1000 rows for snappiness while keeping full stats & csv_export
      const previewRows = batchResult.scored_rows.slice(0, 500);
      res.status(200).json({
        summary: batchResult.summary,
        scored_rows: previewRows,
        total_scored_rows: batchResult.scored_rows.length,
        csv_export: csvExport,
      });
    } catch (err) {
      next(err);
    } finally {
      if (tempFilePath && fs.existsSync(tempFilePath)) {
        try {
          fs.unlinkSync(tempFilePath);
        } catch {
          // ignore cleanup failure
        }
      }
    }
  }
);

// Centralized error handler
app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error("[API Error]", err.message);
  res.status(500).json({
    error: "Internal Server Error",
    message: process.env.NODE_ENV === "production" ? "An unexpected error occurred." : err.message,
  });
});

async function startServer() {
  try {
    await mlClient.ensureWorker();
    console.log("Python ML worker initialized and ready.");
  } catch (err) {
    console.warn("Warning: ML worker failed to pre-warm on startup:", (err as Error).message);
  }

  const server = app.listen(CONFIG.PORT, CONFIG.HOST, () => {
    console.log(`CustomerTech India Retention API running on http://localhost:${CONFIG.PORT}`);
    console.log(`Using Python runtime: ${CONFIG.PYTHON_BIN}`);
    console.log(`Model path: ${CONFIG.MODEL_PATH}`);
  });

  const handleShutdown = () => {
    mlClient.shutdown();
    server.close(() => process.exit(0));
  };
  process.on("SIGINT", handleShutdown);
  process.on("SIGTERM", handleShutdown);
}

startServer();
