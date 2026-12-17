import { config } from "dotenv";

// Load environment variables only in development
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

  // Brevo API configuration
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
    key: "BREVO_SMTP_USER",
    required: true,
  },
  {
    key: "BREVO_SMTP_KEY",
    required: true,
  },
];

interface Env {
  readonly [key: string]: string;
}

const env: Env = process.env as Env;

// Check required keys on startup
const requiredKeys = ENV_VARS.filter((item) => item.required);

// Find missing keys
const missingKeys = requiredKeys.filter((item) => !env[item.key]);

if (missingKeys.length > 0) {
  throw new Error(
    `Missing required env key: ${missingKeys.map((k) => k.key).join(", ")}`,
  );
}

export { env };