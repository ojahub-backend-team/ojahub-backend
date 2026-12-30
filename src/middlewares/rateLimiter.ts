import rateLimit from "express-rate-limit";

const FIFTEEN_MINUTES = 15 * 60 * 1000;

const tooMany = (message: string) => ({
  success: false,
  message,
});

// Registration: failed attempts count.
export const registerRateLimiter = rateLimit({
  windowMs: FIFTEEN_MINUTES,
  limit: 20,
  skipSuccessfulRequests: true,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: tooMany("Too many registration attempts. Please try again later."),
});

// Login: failed attempts count.
export const loginRateLimiter = rateLimit({
  windowMs: FIFTEEN_MINUTES,
  limit: 20,
  skipSuccessfulRequests: true,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: tooMany("Too many login attempts. Please try again later."),
});

export const googleRateLimiter = rateLimit({
  windowMs: FIFTEEN_MINUTES,
  limit: 20,
  skipSuccessfulRequests: true,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: tooMany("Too many Google sign-in attempts. Please try again later."),
});

// Only failed verification attempts count.
export const verifyEmailRateLimiter = rateLimit({
  windowMs: FIFTEEN_MINUTES,
  limit: 15,
  skipSuccessfulRequests: true,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: tooMany("Too many verification attempts. Please try again later."),
});

// Every request counts because it sends an email.
export const resendOtpRateLimiter = rateLimit({
  windowMs: FIFTEEN_MINUTES,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: tooMany("Too many code requests. Please try again later."),
});

// Every request counts.
export const forgotPasswordRateLimiter = rateLimit({
  windowMs: FIFTEEN_MINUTES,
  limit: 5,
  standardHeaders: false,
  legacyHeaders: false,
  message: tooMany("Too many password reset requests. Please try again later."),
});

// Only failed reset attempts count.
export const resetPasswordRateLimiter = rateLimit({
  windowMs: FIFTEEN_MINUTES,
  limit: 10,
  skipSuccessfulRequests: true,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: tooMany("Too many password reset attempts. Please try again later."),
});

// Existing payment initialization.
export const initializePaymentRateLimiter = rateLimit({
  windowMs: FIFTEEN_MINUTES,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: tooMany(
    "Too many payment attempts. Please wait before trying again.",
  ),
});

// Bank account verification and management.
export const businessPaymentAccountRateLimiter = rateLimit({
  windowMs: FIFTEEN_MINUTES,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: tooMany(
    "Too many bank account requests. Please wait before trying again.",
  ),
});

// Public invoice checkout.
export const invoiceCheckoutRateLimiter = rateLimit({
  windowMs: FIFTEEN_MINUTES,
  limit: 30,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: tooMany(
    "Too many invoice checkout requests. Please try again later.",
  ),
});

// Invoice reading operations.
export const invoiceReadRateLimiter = rateLimit({
  windowMs: FIFTEEN_MINUTES,
  limit: 60,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: tooMany("Too many invoice requests. Please try again later."),
});

// Invoice modifications and sharing operations.
export const invoiceWriteRateLimiter = rateLimit({
  windowMs: FIFTEEN_MINUTES,
  limit: 30,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: tooMany(
    "Too many invoice actions. Please wait before trying again.",
  ),
});

// Customer payment recording: authenticated trader.
export const recordCustomerPaymentRateLimiter = rateLimit({
  windowMs: FIFTEEN_MINUTES,
  limit: 30,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: tooMany(
    "Too many payment recording attempts. Please try again later.",
  ),
});

// Customer Paystack checkout initialization.
export const customerPaymentCheckoutRateLimiter = rateLimit({
  windowMs: FIFTEEN_MINUTES,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: tooMany(
    "Too many payment checkout attempts. Please wait before trying again.",
  ),
});

// Paystack payment verification.
export const customerPaymentVerifyRateLimiter = rateLimit({
  windowMs: FIFTEEN_MINUTES,
  limit: 20,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: tooMany(
    "Too many payment verification attempts. Please try again later.",
  ),
});
