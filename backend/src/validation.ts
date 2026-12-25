import { z } from "zod";

export const predictRequestSchema = z.object({
  customerID: z.string().max(64).optional(),
  gender: z.enum(["Male", "Female"]).optional().default("Female"),
  SeniorCitizen: z.union([z.number().int().min(0).max(1), z.boolean()]).optional().default(0).transform((v) => (typeof v === "boolean" ? (v ? 1 : 0) : v)),
  Partner: z.enum(["Yes", "No"]).optional().default("No"),
  Dependents: z.enum(["Yes", "No"]).optional().default("No"),
  tenure: z.coerce.number().finite().min(0, "Tenure must be 0 or greater months.").max(120, "Tenure cannot exceed 120 months."),
  PhoneService: z.enum(["Yes", "No"]).optional().default("Yes"),
  MultipleLines: z.enum(["Yes", "No", "No phone service"]).optional().default("No"),
  InternetService: z.enum(["DSL", "Fiber optic", "No"]).optional().default("Fiber optic"),
  OnlineSecurity: z.enum(["Yes", "No", "No internet service"]).optional().default("No"),
  OnlineBackup: z.enum(["Yes", "No", "No internet service"]).optional().default("No"),
  DeviceProtection: z.enum(["Yes", "No", "No internet service"]).optional().default("No"),
  TechSupport: z.enum(["Yes", "No", "No internet service"]).optional().default("No"),
  StreamingTV: z.enum(["Yes", "No", "No internet service"]).optional().default("No"),
  StreamingMovies: z.enum(["Yes", "No", "No internet service"]).optional().default("No"),
  Contract: z.enum(["Month-to-month", "One year", "Two year"]),
  PaperlessBilling: z.enum(["Yes", "No"]).optional().default("Yes"),
  PaymentMethod: z
    .enum([
      "Electronic check",
      "Mailed check",
      "Bank transfer (automatic)",
      "Credit card (automatic)",
    ])
    .optional()
    .default("Electronic check"),
  MonthlyCharges: z.coerce
    .number()
    .finite()
    .positive("MonthlyCharges must be greater than 0.")
    .max(1000, "MonthlyCharges exceeds valid plan range."),
  TotalCharges: z
    .union([z.number().finite().min(0, "TotalCharges must be 0 or greater."), z.string(), z.null()])
    .optional()
    .transform((val) => {
      if (val === undefined || val === null) return undefined;
      if (typeof val === "number") return val;
      const trimmed = val.trim();
      if (trimmed === "") return undefined;
      const parsed = Number(trimmed);
      if (Number.isNaN(parsed) || parsed < 0) {
        return NaN;
      }
      return parsed;
    })
    .refine((val) => val === undefined || !Number.isNaN(val), {
      message: "TotalCharges must be a non-negative number or blank.",
    }),
});

export type PredictRequestInput = z.infer<typeof predictRequestSchema>;

export const REQUIRED_CSV_COLUMNS = [
  "tenure",
  "Contract",
  "MonthlyCharges",
];
