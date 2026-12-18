import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";

const configDirectory = path.dirname(fileURLToPath(import.meta.url));
const serverDirectory = path.resolve(configDirectory, "../..");
const repositoryDirectory = path.resolve(serverDirectory, "..");

dotenv.config({ path: path.resolve(serverDirectory, ".env"), override: false });
dotenv.config({
  path: path.resolve(repositoryDirectory, ".env"),
  override: false,
});

const envSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  PORT: z.coerce.number().int().positive().default(5000),
  DATABASE_URL: z.union([z.string().min(1), z.literal("")]).optional(),
  MONGODB_URI: z.union([z.string().min(1), z.literal("")]).optional(),
  CRON_SECRET: z.union([z.string().min(1), z.literal("")]).optional(),
  GEMINI_API_KEY: z.union([z.string().min(1), z.literal("")]).optional(),
  DISCOVERY_FEED_URL: z.union([z.string().url(), z.literal("")]).optional(),
  GEMINI_MODEL: z.union([z.string().min(1), z.literal("")]).optional(),
  JWT_SECRET: z.union([z.string().min(32), z.literal("")]).optional(),
  GOOGLE_CLIENT_ID: z.union([z.string().min(1), z.literal("")]).optional(),
  GOOGLE_CLIENT_SECRET: z.union([z.string().min(1), z.literal("")]).optional(),
  CLIENT_URL: z.union([z.string().url(), z.literal("")]).optional(),
  SERVER_URL: z.union([z.string().url(), z.literal("")]).optional(),
  SKIP_EMAIL_VERIFICATION: z.preprocess(
    (value) =>
      typeof value === "string" ? value.trim().toLowerCase() === "true" : value,
    z.boolean().default(false),
  ),
  RESEND_API_KEY: z.union([z.string().min(1), z.literal("")]).optional(),
  BREVO_API_KEY: z.union([z.string().min(1), z.literal("")]).optional(),
  MAILGUN_API_KEY: z.union([z.string().min(1), z.literal("")]).optional(),
  MAILGUN_DOMAIN: z.union([z.string().min(1), z.literal("")]).optional(),
  MAILGUN_REGION: z.union([z.string().min(1), z.literal("")]).optional(),
  MAILGUN_EU: z.union([z.string().min(1), z.literal("")]).optional(),
  EMAIL_FROM: z.union([z.string().min(1), z.literal("")]).optional(),
  SMTP_USER: z.union([z.string().min(1), z.literal("")]).optional(),
  SMTP_PASS: z.union([z.string().min(1), z.literal("")]).optional(),
});

// Render injects these as OS environment variables; dotenv only fills missing
// values locally, and an absent .env file does not prevent this parse.
export const env = envSchema.parse({
  ...process.env,
  RESEND_API_KEY: process.env.RESEND_API_KEY,
  EMAIL_FROM: process.env.EMAIL_FROM,
});
