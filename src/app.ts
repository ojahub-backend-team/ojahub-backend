import cors from "cors";
import mongoose from "mongoose";
import express, {
  type NextFunction,
  type Response,
  type Request,
} from "express";
import { env } from "./config/keys.js";
import compression from "compression";
import helmet from "helmet";
import type {} from "./types/express.js";
import { createSessionMiddleware } from "./config/session.js";

import {
  appErrorHandler,
  createExpressLogger,
  notFoundRoutes,
  globalErrorHandlers,
} from "./middlewares/error.middleware.js";

import { compressionOptions, helmetOptions } from "./libs/option.js";

import authRoutes from "./routes/auth.routes.js";
import onboardingRoutes from "./routes/onboarding.routes.js";
import subscriptionRoutes from "./routes/subscription.routes.js";
import paymentRoutes from "./routes/payment.routes.js";
import paystackWebhookRoutes from "./routes/paystack-webhook.routes.js";
import businessRoutes from "./routes/business.routes.js";
import priceProfileRoutes from "./routes/price-profile.routes.js";
import stockTransferRoutes from "./routes/stockTransfer.routes.js";
import locationRoutes from "./routes/location.routes.js";
import stockRoutes from "./routes/stock.routes.js";
import productRoutes from "./routes/product.routes.js";
import invoiceRoutes from "./routes/invoice.routes.js";
import businessPaymentAccountRoutes from "./routes/business-payment-account.routes.js";
import customerRoutes from "./routes/customer.routes.js";
import customerPaymentRoutes from "./routes/customer-payment.routes.js";
import settingsRoutes from "./routes/settings.routes.js";

declare global {
  namespace Express {
    interface Request {
      requestTime?: string;
      rawBody?: Buffer;
    }
  }
}

const app = express();

// Trust proxy.
app.set("trust proxy", 1);

// Set up global process-level error handlers.
globalErrorHandlers();

// CORS configuration.
const allowedOrigins: string[] = [
  env.CLIENT_URL,
  "http://localhost:5173",
  "http://127.0.0.1:5173",
].filter(Boolean) as string[];

const corsOptions: cors.CorsOptions = {
  origin: (origin, callback) => {
    if (!origin || allowedOrigins.includes(origin)) {
      callback(null, true);
    } else {
      callback(new Error("Not allowed by CORS"));
    }
  },
  credentials: true,
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type"],
  optionsSuccessStatus: 200,
};

app.use((req: Request, _res: Response, next: NextFunction) => {
  req.requestTime = new Date().toISOString();
  next();
});

// Health check.
app.get("/health", (_req, res) => {
  const dbUp = mongoose.connection.readyState === 1;

  res
    .status(dbUp ? 200 : 503)
    .json({ status: dbUp ? "ok" : "database unavailable" });
});

app.use(createExpressLogger());
app.use(cors(corsOptions));
app.use(helmet(helmetOptions));
app.use(createSessionMiddleware());

// Paystack webhook must receive the original raw request body.
app.use(
  "/api/payment/webhook",
  express.raw({ type: "application/json", limit: "1mb" }),
  paystackWebhookRoutes,
);

app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true, limit: "1mb" }));
app.use(compression(compressionOptions));
app.disable("x-powered-by");

// API routes.
app.use("/api/auth", authRoutes);
app.use("/api/onboarding", onboardingRoutes);
app.use("/api/subscription", subscriptionRoutes);
app.use("/api/payment", paymentRoutes);
app.use("/api/businesses", businessRoutes);
app.use("/api/business-payment-account", businessPaymentAccountRoutes);

app.use("/api/customer-payments", customerPaymentRoutes);
app.use("/api/customers", customerRoutes);

app.use("/api/price-profiles", priceProfileRoutes);
app.use("/api/stock-transfers", stockTransferRoutes);
app.use("/api/locations", locationRoutes);
app.use("/api/products", productRoutes);
app.use("/api/stock", stockRoutes);
app.use("/api/invoices", invoiceRoutes);
app.use("/api/settings", settingsRoutes);

// Handle 404 and global errors.
app.use(notFoundRoutes);
app.use(appErrorHandler);

export default app;
