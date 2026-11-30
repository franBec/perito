import { z } from "zod";

function optionalText(value: unknown): unknown {
  return typeof value === "string" && value.trim().length === 0
    ? undefined
    : value;
}

export const envSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  DATABASE_URL: z.url(),
  DATABASE_URL_TEST: z.url().optional(),
  BETTER_AUTH_SECRET: z.string().min(32),
  BETTER_AUTH_URL: z.url(),
  DEMO_EMAIL: z.email(),
  DEMO_PASSWORD: z.string().min(1),
  DEMO_MODE: z
    .enum(["true", "false"])
    .default("true")
    .transform((value) => value === "true"),
  DEMO_RESET_TOKEN: z.preprocess(optionalText, z.string().min(32).optional()),
  DEMO_NOW: z.preprocess(
    optionalText,
    z.iso.datetime({ offset: true }).optional(),
  ),
  EMAIL_GATEWAY: z.enum(["mock", "resend"]).default("mock"),
  INSURER_GATEWAY: z.enum(["mock"]).default("mock"),
  LLM_MODE: z.enum(["live", "fixture"]).default("live"),
  OPENROUTER_API_KEY: z.string().optional(),
  OPENROUTER_MODEL_PRIMARY: z.string().default("deepseek/deepseek-v4.1-flash"),
  OPENROUTER_MODEL_FALLBACK: z.string().default("z-ai/glm-5.3-flash"),
  OPENROUTER_TIMEOUT_MS: z.coerce.number().int().positive().default(20_000),
  WORKER_ID: z.string().optional(),
  WORKER_POLL_MS: z.coerce.number().int().positive().default(1000),
  WORKER_LEASE_MS: z.coerce.number().int().positive().default(90_000),
  WORKER_BACKOFF_BASE_MS: z.coerce.number().int().positive().default(1000),
  WORKER_BACKOFF_MAX_MS: z.coerce.number().int().positive().default(60_000),
  UPLOAD_DIR: z.string().min(1).default("./uploads"),
  UPLOAD_MAX_FILE_BYTES: z.coerce.number().int().positive().default(10_485_760),
  UPLOAD_MAX_TOTAL_BYTES: z.coerce
    .number()
    .int()
    .positive()
    .default(26_214_400),
});

export type Env = z.infer<typeof envSchema>;
