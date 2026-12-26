import { createHmac, timingSafeEqual } from "crypto";
import { env } from "../config/keys.js";

const PAYSTACK_BASE_URL = "https://api.paystack.co";
const REQUEST_TIMEOUT_MS = 15_000;

/**
 * Verifies the authenticity of a Paystack webhook request.
 */
export const verifyPaystackWebhookSignature = (
  rawBody: Buffer,
  signature: string | undefined,
): boolean => {
  if (
    !signature ||
    !Buffer.isBuffer(rawBody) ||
    !/^[a-f0-9]{128}$/i.test(signature)
  ) {
    return false;
  }

  const expectedSignature = createHmac("sha512", env.PAYSTACK_SECRET_KEY)
    .update(rawBody)
    .digest("hex");

  const receivedBuffer = Buffer.from(signature, "hex");
  const expectedBuffer = Buffer.from(expectedSignature, "hex");

  if (receivedBuffer.length !== expectedBuffer.length) {
    return false;
  }

  return timingSafeEqual(receivedBuffer, expectedBuffer);
};

interface PaystackApiResponse<T> {
  status: boolean;
  message: string;
  data: T;
}

export interface PaystackInitializationData {
  authorization_url: string;
  access_code: string;
  reference: string;
}

export interface PaystackVerificationData {
  id: number;
  status: string;
  reference: string;
  amount: number;
  currency: string;
  paid_at: string | null;
  channel: string;
  subaccount?: {
    subaccount_code?: string;
  } | null;
}

/**
 * Temporary bank-transfer account returned by Paystack.
 */
export interface PaystackBankTransferChargeData {
  reference: string;
  status: string;
  display_text?: string;
  account_name: string;
  account_number: string;
  bank: {
    name: string;
    slug?: string;
    id?: number;
  };
  account_expires_at: string;
}

/**
 * Input for initializing a temporary bank-transfer account.
 */
export interface PaystackBankTransferInput {
  email: string;
  amountKobo: number;
  reference: string;
  subaccount: string;
  metadata?: Record<string, unknown>;
  accountExpiresAt?: string;
}

export interface PaystackBank {
  name: string;
  code: string;
  currency: string;
  type: string;
  active: boolean;
  is_deleted?: boolean;
}

export interface PaystackResolvedAccount {
  account_number: string;
  account_name: string;
  bank_id?: number;
}

export interface CreatePaystackSubaccountInput {
  businessName: string;
  bankCode: string;
  accountNumber: string;
  contactEmail?: string;
  contactName?: string;
  contactPhone?: string;
}

export interface UpdatePaystackSubaccountInput {
  businessName?: string;
  bankCode: string;
  accountNumber: string;
  contactEmail?: string;
  contactName?: string;
  contactPhone?: string;
}

export interface PaystackSubaccountData {
  id: number;
  business_name: string;
  account_name: string;
  account_number: string;
  settlement_bank: string;
  percentage_charge: number;
  subaccount_code: string;
  active: boolean;
}

export interface PaystackTransactionOptions {
  subaccount?: string;
  metadata?: Record<string, unknown>;
}

export class PaystackServiceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PaystackServiceError";
  }
}

/**
 * Reusable HTTP client for communicating with Paystack.
 */
const paystackRequest = async <T>(
  endpoint: string,
  options: RequestInit = {},
): Promise<T> => {
  let response: Response;

  try {
    response = await fetch(`${PAYSTACK_BASE_URL}${endpoint}`, {
      ...options,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      headers: {
        Authorization: `Bearer ${env.PAYSTACK_SECRET_KEY}`,
        "Content-Type": "application/json",
        Accept: "application/json",
        ...options.headers,
      },
    });
  } catch (error) {
    if (error instanceof Error && error.name === "TimeoutError") {
      throw new PaystackServiceError(
        "Paystack request timed out. Please try again.",
      );
    }

    throw new PaystackServiceError(
      "Unable to communicate with Paystack. Please try again.",
    );
  }

  let result: PaystackApiResponse<T>;

  try {
    result = (await response.json()) as PaystackApiResponse<T>;
  } catch {
    throw new PaystackServiceError("Paystack returned an invalid response.");
  }

  if (!response.ok || !result.status) {
    throw new PaystackServiceError(
      result.message || "Paystack request failed.",
    );
  }

  return result.data;
};

/**
 * Retrieves supported Nigerian banks from Paystack.
 */
export const getPaystackBanks = async (): Promise<PaystackBank[]> => {
  const banks = await paystackRequest<PaystackBank[]>(
    "/bank?country=nigeria&currency=NGN&perPage=100",
    { method: "GET" },
  );

  return banks.filter((bank) => bank.active && !bank.is_deleted);
};

/**
 * Resolves a Nigerian bank account number.
 */
export const resolvePaystackAccount = async (
  accountNumber: string,
  bankCode: string,
): Promise<PaystackResolvedAccount> => {
  if (!/^\d{10}$/.test(accountNumber)) {
    throw new PaystackServiceError(
      "A valid 10-digit Nigerian bank account number is required.",
    );
  }

  if (!bankCode.trim()) {
    throw new PaystackServiceError("Bank code is required.");
  }

  const query = new URLSearchParams({
    account_number: accountNumber,
    bank_code: bankCode.trim(),
  });

  return paystackRequest<PaystackResolvedAccount>(
    `/bank/resolve?${query.toString()}`,
    { method: "GET" },
  );
};

/**
 * Creates a Paystack subaccount for a trader's business.
 * OjaHub does not take commission from customer sales.
 */
export const createPaystackSubaccount = async (
  input: CreatePaystackSubaccountInput,
): Promise<PaystackSubaccountData> => {
  const {
    businessName,
    bankCode,
    accountNumber,
    contactEmail,
    contactName,
    contactPhone,
  } = input;

  if (!businessName.trim()) {
    throw new PaystackServiceError("Business name is required.");
  }

  if (!bankCode.trim()) {
    throw new PaystackServiceError("Bank code is required.");
  }

  if (!/^\d{10}$/.test(accountNumber)) {
    throw new PaystackServiceError(
      "A valid 10-digit Nigerian bank account number is required.",
    );
  }

  if (contactEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)) {
    throw new PaystackServiceError("A valid contact email is required.");
  }

  return paystackRequest<PaystackSubaccountData>("/subaccount", {
    method: "POST",
    body: JSON.stringify({
      business_name: businessName.trim(),
      settlement_bank: bankCode.trim(),
      account_number: accountNumber,
      percentage_charge: 0,
      ...(contactEmail && {
        primary_contact_email: contactEmail.trim().toLowerCase(),
      }),
      ...(contactName && {
        primary_contact_name: contactName.trim(),
      }),
      ...(contactPhone && {
        primary_contact_phone: contactPhone.trim(),
      }),
    }),
  });
};

/**
 * Updates an existing Paystack subaccount.
 */
export const updatePaystackSubaccount = async (
  subaccountCode: string,
  input: UpdatePaystackSubaccountInput,
): Promise<PaystackSubaccountData> => {
  const {
    businessName,
    bankCode,
    accountNumber,
    contactEmail,
    contactName,
    contactPhone,
  } = input;

  if (!subaccountCode.trim()) {
    throw new PaystackServiceError("Paystack subaccount code is required.");
  }

  if (!businessName?.trim()) {
    throw new PaystackServiceError("Business name is required.");
  }

  if (!bankCode.trim()) {
    throw new PaystackServiceError("Bank code is required.");
  }

  if (!/^\d{10}$/.test(accountNumber)) {
    throw new PaystackServiceError(
      "A valid 10-digit Nigerian bank account number is required.",
    );
  }

  if (contactEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)) {
    throw new PaystackServiceError("A valid contact email is required.");
  }

  return paystackRequest<PaystackSubaccountData>(
    `/subaccount/${encodeURIComponent(subaccountCode.trim())}`,
    {
      method: "PUT",
      body: JSON.stringify({
        business_name: businessName.trim(),
        settlement_bank: bankCode.trim(),
        account_number: accountNumber,
        ...(contactEmail && {
          primary_contact_email: contactEmail.trim().toLowerCase(),
        }),
        ...(contactName && {
          primary_contact_name: contactName.trim(),
        }),
        ...(contactPhone && {
          primary_contact_phone: contactPhone.trim(),
        }),
      }),
    },
  );
};

/**
 * Initializes an existing Paystack hosted-checkout transaction.
 * Retained for subscription payments and existing integrations.
 */
export const initializePaystackTransaction = async (
  email: string,
  amountKobo: number,
  reference: string,
  transactionOptions: PaystackTransactionOptions = {},
): Promise<PaystackInitializationData> => {
  if (!email.trim()) {
    throw new PaystackServiceError("Customer email is required.");
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new PaystackServiceError("A valid customer email is required.");
  }

  if (!Number.isSafeInteger(amountKobo) || amountKobo <= 0) {
    throw new PaystackServiceError("A valid transaction amount is required.");
  }

  if (!reference.trim()) {
    throw new PaystackServiceError("Transaction reference is required.");
  }

  const { subaccount, metadata } = transactionOptions;

  if (subaccount !== undefined && !subaccount.trim()) {
    throw new PaystackServiceError("A valid Paystack subaccount is required.");
  }

  if (
    metadata !== undefined &&
    (typeof metadata !== "object" ||
      metadata === null ||
      Array.isArray(metadata))
  ) {
    throw new PaystackServiceError("Invalid transaction metadata.");
  }

  return paystackRequest<PaystackInitializationData>(
    "/transaction/initialize",
    {
      method: "POST",
      body: JSON.stringify({
        email: email.trim().toLowerCase(),
        amount: amountKobo,
        reference: reference.trim(),
        currency: "NGN",
        callback_url: `${env.CLIENT_URL.replace(/\/$/, "")}/payment/callback`,
        ...(subaccount && { subaccount: subaccount.trim() }),
        ...(metadata && { metadata }),
      }),
    },
  );
};

/**
 * Creates a temporary bank-transfer account through Paystack's
 * Charge API.
 */
export const initializePaystackBankTransfer = async (
  input: PaystackBankTransferInput,
): Promise<PaystackBankTransferChargeData> => {
  const {
    email,
    amountKobo,
    reference,
    subaccount,
    metadata,
    accountExpiresAt,
  } = input;

  if (
    typeof email !== "string" ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
  ) {
    throw new PaystackServiceError("A valid customer email is required.");
  }

  if (!Number.isSafeInteger(amountKobo) || amountKobo <= 0) {
    throw new PaystackServiceError("A valid transaction amount is required.");
  }

  if (!reference.trim()) {
    throw new PaystackServiceError("Transaction reference is required.");
  }

  if (!subaccount.trim()) {
    throw new PaystackServiceError("A valid Paystack subaccount is required.");
  }

  if (
    metadata !== undefined &&
    (typeof metadata !== "object" ||
      metadata === null ||
      Array.isArray(metadata))
  ) {
    throw new PaystackServiceError("Invalid transaction metadata.");
  }

  const expiry = accountExpiresAt
    ? new Date(accountExpiresAt)
    : new Date(Date.now() + 60 * 60 * 1000);

  if (Number.isNaN(expiry.getTime())) {
    throw new PaystackServiceError(
      "A valid bank-transfer account expiry date is required.",
    );
  }

  const remainingTime = expiry.getTime() - Date.now();

  if (remainingTime < 15 * 60 * 1000 || remainingTime > 8 * 60 * 60 * 1000) {
    throw new PaystackServiceError(
      "The temporary account expiry must be between 15 minutes and 8 hours.",
    );
  }

  const transaction = await paystackRequest<PaystackBankTransferChargeData>(
    "/charge",
    {
      method: "POST",
      body: JSON.stringify({
        email: email.trim().toLowerCase(),
        amount: String(amountKobo),
        reference: reference.trim(),
        subaccount: subaccount.trim(),
        bank_transfer: {
          account_expires_at: expiry.toISOString(),
        },
        ...(metadata && { metadata }),
      }),
    },
  );

  if (
    transaction.status !== "pending_bank_transfer" ||
    !transaction.account_name ||
    !transaction.account_number ||
    !transaction.bank?.name ||
    !transaction.account_expires_at
  ) {
    throw new PaystackServiceError(
      "Paystack did not return valid temporary bank-transfer details.",
    );
  }

  return transaction;
};

/**
 * Verifies a transaction using its Paystack reference.
 */
export const verifyPaystackTransaction = async (
  reference: string,
): Promise<PaystackVerificationData> => {
  if (!reference.trim()) {
    throw new PaystackServiceError("Transaction reference is required.");
  }

  return paystackRequest<PaystackVerificationData>(
    `/transaction/verify/${encodeURIComponent(reference.trim())}`,
    { method: "GET" },
  );
};
