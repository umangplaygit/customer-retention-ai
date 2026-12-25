import fs from "fs";
import path from "path";
import dotenv from "dotenv";

dotenv.config();

const defaultRoot = path.resolve(__dirname, "../..");
export const PROJECT_ROOT = process.env.PROJECT_ROOT
  ? path.resolve(process.env.PROJECT_ROOT)
  : defaultRoot;

function resolvePythonBin(): string {
  if (process.env.PYTHON_BIN) return process.env.PYTHON_BIN;
  const venvPython = path.join(PROJECT_ROOT, ".venv", "bin", "python");
  if (fs.existsSync(venvPython)) return venvPython;
  return "python3";
}

export const CONFIG = {
  PORT: Number(process.env.PORT || 4000),
  HOST: process.env.HOST || "0.0.0.0",
  MODEL_VERSION: process.env.MODEL_VERSION || "v1.0",
  RISK_THRESHOLD: Number(process.env.RISK_THRESHOLD || 0.65),
  PYTHON_BIN: resolvePythonBin(),
  DATA_PATH: process.env.DATA_PATH || path.join(PROJECT_ROOT, "data", "customer_churn.csv"),
  ML_DIR: path.join(PROJECT_ROOT, "ml"),
  MODEL_PATH: process.env.MODEL_PATH || path.join(PROJECT_ROOT, "ml", "churn_pipeline_v1.joblib"),
  METADATA_PATH: process.env.METADATA_PATH || path.join(PROJECT_ROOT, "ml", "model_metadata.json"),
  PREDICT_SCRIPT: path.join(PROJECT_ROOT, "ml", "predict.py"),
  LOG_LEVEL: process.env.LOG_LEVEL || "info",
};
