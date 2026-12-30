import { config } from "dotenv";

// Load environment variables from .env only outside production.
if (process.env.NODE_ENV !== "production") {
  config();
}

interface EnvSpec {
  key: string;
  required?: boolean;
}

const ENV_VARS: EnvSpec[] = [
  {
    key: "MONGO_URI",
    required: true,
  },
  {
    key: "NODE_ENV",
    required: true,
  },
  {
    key: "GOOGLE_CLIENT_ID",
    required: true,
  },
  {
    key: "DB_NAME",
    required: true,
  },
  {
    key: "SESSION_MAX_AGE",
    required: false,
  },
  {
    key: "SESSION_SECRET",
    required: true,
  },
  {
    key: "BREVO_API_KEY",
    required: true,
  },
  {
    key: "BREVO_SENDER_EMAIL",
    required: true,
  },
  {
    key: "PAYSTACK_SECRET_KEY",
    required: true,
  },
  {
    key: "CLIENT_URL",
    required: true,
  },
  {
    key: "BANK_ACCOUNT_ENCRYPTION_KEY",
    required: true,
  },
];

interface Env {
  readonly [key: string]: string;
}

const env: Env = process.env as Env;

// Check required environment variables on startup.
const requiredKeys = ENV_VARS.filter((item) => item.required);

// Find missing required environment variables.
const missingKeys = requiredKeys.filter((item) => !env[item.key]);

if (missingKeys.length > 0) {
  throw new Error(
    `Missing required env key: ${missingKeys.map((k) => k.key).join(", ")}`,
  );
}

// Validate the bank account encryption key format.
if (!/^[a-fA-F0-9]{64}$/.test(env.BANK_ACCOUNT_ENCRYPTION_KEY)) {
  throw new Error(
    "BANK_ACCOUNT_ENCRYPTION_KEY must be a valid 64-character hexadecimal key.",
  );
}

export { env };
