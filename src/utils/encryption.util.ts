import { createCipheriv, createDecipheriv, randomBytes } from "crypto";

const ENCRYPTION_ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;
const KEY_LENGTH = 32;

/**
 * Retrieves and validates the bank account encryption key.
 *
 * The key must be a 64-character hexadecimal string
 * representing 32 bytes.
 */
const getEncryptionKey = (): Buffer => {
  const secret = process.env.BANK_ACCOUNT_ENCRYPTION_KEY;

  if (!secret || !/^[a-fA-F0-9]{64}$/.test(secret)) {
    throw new Error(
      "BANK_ACCOUNT_ENCRYPTION_KEY must be a valid 64-character hexadecimal key.",
    );
  }

  const key = Buffer.from(secret, "hex");

  if (key.length !== KEY_LENGTH) {
    throw new Error("Invalid bank account encryption key length.");
  }

  return key;
};

/**
 * Encrypts a Nigerian bank account number using AES-256-GCM.
 *
 * The returned value contains:
 * version: IV:authentication tag:ciphertext
 */
export const encryptBankAccountNumber = (accountNumber: string): string => {
  if (!/^\d{10}$/.test(accountNumber)) {
    throw new Error("A valid 10-digit bank account number is required.");
  }

  const key = getEncryptionKey();
  const iv = randomBytes(IV_LENGTH);

  const cipher = createCipheriv(ENCRYPTION_ALGORITHM, key, iv);

  const encrypted = Buffer.concat([
    cipher.update(accountNumber, "utf8"),
    cipher.final(),
  ]);

  const authTag = cipher.getAuthTag();

  return [
    "v1",
    iv.toString("hex"),
    authTag.toString("hex"),
    encrypted.toString("hex"),
  ].join(":");
};

/**
 * Decrypts a bank account number previously encrypted
 * by encryptBankAccountNumber.
 *
 * Authentication is verified before the plaintext is returned.
 */
export const decryptBankAccountNumber = (
  encryptedAccountNumber: string,
): string => {
  const parts = encryptedAccountNumber.split(":");

  if (parts.length !== 4 || parts[0] !== "v1") {
    throw new Error("Invalid encrypted bank account format.");
  }

  const [, ivHex, authTagHex, encryptedHex] = parts;

  if (
    !/^[a-fA-F0-9]{24}$/.test(ivHex) ||
    !/^[a-fA-F0-9]{32}$/.test(authTagHex) ||
    !/^[a-fA-F0-9]{20}$/.test(encryptedHex)
  ) {
    throw new Error("Invalid encrypted bank account data.");
  }

  const key = getEncryptionKey();

  const iv = Buffer.from(ivHex, "hex");
  const authTag = Buffer.from(authTagHex, "hex");
  const encrypted = Buffer.from(encryptedHex, "hex");

  const decipher = createDecipheriv(ENCRYPTION_ALGORITHM, key, iv);

  decipher.setAuthTag(authTag);

  const decrypted = Buffer.concat([
    decipher.update(encrypted),
    decipher.final(),
  ]);

  const accountNumber = decrypted.toString("utf8");

  if (!/^\d{10}$/.test(accountNumber)) {
    throw new Error("Decrypted bank account number is invalid.");
  }

  return accountNumber;
};
