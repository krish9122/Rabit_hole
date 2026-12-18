
import "dotenv/config";
import { z } from "zod";

// Validate that each configured frontend origin is a valid HTTP(S) origin.
const originSchema = z.string().url().refine((value) => {
  const url = new URL(value);

  // Only allow HTTP or HTTPS origins without paths, queries or fragments.
  return (
    ["http:", "https:"].includes(url.protocol) &&
    url.origin === value
  );
}, "Each CORS origin must be a valid HTTP(S) origin");

// Validate environment variables before starting the server.
const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]),

  PORT: z.coerce.number().int().min(1).max(65_535).default(3000),

  DATABASE_URL: z.string().url().refine(
    (value) =>
      value.startsWith("postgresql://") ||
      value.startsWith("postgres://"),
    "DATABASE_URL must be a PostgreSQL connection URL",
  ),

  // Multiple origins are separated by commas.
  CORS_ORIGIN: z.string().min(1),
});

const result = envSchema.safeParse(process.env);

if (!result.success) {
  const details = result.error.issues
    .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
    .join("\n");

  throw new Error(`Invalid environment configuration:\n${details}`);
}

// Parse and validate every configured frontend origin.
const allowedOrigins = result.data.CORS_ORIGIN
  .split(",")
  .map((origin) => origin.trim());

if (
  allowedOrigins.length === 0 ||
  allowedOrigins.some((origin) => !originSchema.safeParse(origin).success)
) {
  throw new Error("Invalid CORS_ORIGIN: provide valid HTTP(S) frontend origins.");
}

// Export validated configuration and the reusable origin allowlist.
export const env = {
  ...result.data,
  allowedOrigins,
};
