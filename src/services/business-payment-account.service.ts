import mongoose from "mongoose";

import BusinessModel from "../models/business.model.js";
import BusinessPaymentAccountModel from "../models/business-payment-account.js";
import UserModel from "../models/user.model.js";

import {
  encryptBankAccountNumber,
  decryptBankAccountNumber,
} from "../utils/encryption.util.js";

import {
  getPaystackBanks,
  resolvePaystackAccount,
  createPaystackSubaccount,
  updatePaystackSubaccount,
  PaystackServiceError,
} from "./paystack.service.js";

/**
 * Input required when registering or changing a business bank account.
 */
export interface BusinessBankAccountInput {
  accountNumber: string;
  bankCode: string;
}

/**
 * Consistent error class for business payment account operations.
 */
export class BusinessPaymentAccountServiceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BusinessPaymentAccountServiceError";
  }
}

/**
 * Validates MongoDB IDs before using them.
 */
const validateObjectId = (id: string, fieldName: string): void => {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new BusinessPaymentAccountServiceError(`Invalid ${fieldName}.`);
  }
};

/**
 * Confirms that the authenticated user owns the requested business.
 *
 * We check the Business collection directly instead of trusting
 * the active businessId stored in the user's session.
 */
const getOwnedBusiness = async (userId: string, businessId: string) => {
  validateObjectId(userId, "user ID");
  validateObjectId(businessId, "business ID");

  const business = await BusinessModel.findOne({
    _id: businessId,
    owner: userId,
  });

  if (!business) {
    throw new BusinessPaymentAccountServiceError(
      "You are not authorized to manage this business.",
    );
  }

  return business;
};

/**
 * Retrieves and validates a bank selected by the trader.
 *
 * Using Paystack's bank list prevents arbitrary bank codes
 * from being submitted.
 */
const getSelectedBank = async (bankCode: string) => {
  if (!bankCode || !bankCode.trim()) {
    throw new BusinessPaymentAccountServiceError("Please select a valid bank.");
  }

  const banks = await getPaystackBanks();

  const bank = banks.find((item) => item.code === bankCode.trim());

  if (!bank) {
    throw new BusinessPaymentAccountServiceError(
      "The selected bank is not supported by Paystack.",
    );
  }

  return bank;
};

/**
 * Validates and resolves a trader's bank account.
 *
 * Paystack confirms the account name associated with
 * the account number and selected bank.
 */
const verifyBankAccount = async (accountNumber: string, bankCode: string) => {
  if (!/^\d{10}$/.test(accountNumber)) {
    throw new BusinessPaymentAccountServiceError(
      "A valid 10-digit Nigerian bank account number is required.",
    );
  }

  const bank = await getSelectedBank(bankCode);

  const resolvedAccount = await resolvePaystackAccount(
    accountNumber,
    bank.code,
  );

  if (!resolvedAccount.account_name?.trim()) {
    throw new BusinessPaymentAccountServiceError(
      "Paystack could not verify the account name.",
    );
  }

  return {
    accountName: resolvedAccount.account_name.trim(),
    bankName: bank.name,
    bankCode: bank.code,
  };
};

/**
 * Retrieves supported Nigerian banks.
 */
export const getBusinessPaymentBanks = async () => {
  try {
    return await getPaystackBanks();
  } catch (error) {
    if (error instanceof PaystackServiceError) {
      throw new BusinessPaymentAccountServiceError(error.message);
    }

    throw error;
  }
};

/**
 * Verifies a bank account before it is saved.
 *
 * This operation does not create a Paystack subaccount
 * or store any bank details.
 */
export const verifyBusinessBankAccount = async (
  userId: string,
  businessId: string,
  input: BusinessBankAccountInput,
) => {
  await getOwnedBusiness(userId, businessId);

  try {
    const verified = await verifyBankAccount(
      input.accountNumber,
      input.bankCode,
    );

    return {
      accountName: verified.accountName,
      bankName: verified.bankName,
      bankCode: verified.bankCode,
      accountNumberLast4: input.accountNumber.slice(-4),
    };
  } catch (error) {
    if (error instanceof PaystackServiceError) {
      throw new BusinessPaymentAccountServiceError(error.message);
    }

    throw error;
  }
};

/**
 * Registers a bank account for a business.
 *
 * Process:
 * 1. Confirm business ownership.
 * 2. Confirm the trader exists.
 * 3. Verify the bank account through Paystack.
 * 4. Encrypt the account number.
 * 5. Create the Paystack subaccount.
 * 6. Save the verified details in MongoDB.
 */
export const createBusinessPaymentAccount = async (
  userId: string,
  businessId: string,
  input: BusinessBankAccountInput,
) => {
  const business = await getOwnedBusiness(userId, businessId);

  const existingAccount = await BusinessPaymentAccountModel.findOne({
    businessId: business._id,
  });

  if (existingAccount) {
    throw new BusinessPaymentAccountServiceError(
      "This business already has a payment account. Please update the existing account instead.",
    );
  }

  const user = await UserModel.findById(userId).select("name email phone");

  if (!user) {
    throw new BusinessPaymentAccountServiceError(
      "Trader account could not be found.",
    );
  }

  try {
    const verified = await verifyBankAccount(
      input.accountNumber,
      input.bankCode,
    );

    // Encrypt before making the external subaccount request.
    const encryptedAccountNumber = encryptBankAccountNumber(
      input.accountNumber,
    );

    const subaccount = await createPaystackSubaccount({
      businessName: business.name,
      bankCode: verified.bankCode,
      accountNumber: input.accountNumber,
      contactEmail: user.email,
      contactName: user.name,
      ...(user.phone && {
        contactPhone: user.phone,
      }),
    });

    if (!subaccount.subaccount_code) {
      throw new BusinessPaymentAccountServiceError(
        "Paystack did not return a valid subaccount code.",
      );
    }

    const paymentAccount = await BusinessPaymentAccountModel.create({
      businessId: business._id,
      userId: user._id,
      accountName: verified.accountName,
      bankName: verified.bankName,
      bankCode: verified.bankCode,
      accountNumberEncrypted: encryptedAccountNumber,
      accountNumberLast4: input.accountNumber.slice(-4),
      subaccountCode: subaccount.subaccount_code,
      status: "active",
    });

    return {
      id: paymentAccount._id,
      accountName: paymentAccount.accountName,
      bankName: paymentAccount.bankName,
      bankCode: paymentAccount.bankCode,
      accountNumberLast4: paymentAccount.accountNumberLast4,
      status: paymentAccount.status,
      createdAt: paymentAccount.createdAt,
    };
  } catch (error) {
    if (error instanceof PaystackServiceError) {
      throw new BusinessPaymentAccountServiceError(error.message);
    }

    if (error instanceof mongoose.Error && error.name === "ValidationError") {
      throw new BusinessPaymentAccountServiceError(
        "The payment account details could not be saved.",
      );
    }

    throw error;
  }
};

/**
 * Retrieves a business's saved bank account.
 *
 * Only the verified business owner can use this operation.
 * The full account number is decrypted for the owner.
 */
export const getBusinessPaymentAccount = async (
  userId: string,
  businessId: string,
) => {
  const business = await getOwnedBusiness(userId, businessId);

  const paymentAccount = await BusinessPaymentAccountModel.findOne({
    businessId: business._id,
    userId: business.owner,
  }).select("+accountNumberEncrypted");

  if (!paymentAccount) {
    throw new BusinessPaymentAccountServiceError(
      "This business has not registered a payment account.",
    );
  }

  if (paymentAccount.status !== "active") {
    throw new BusinessPaymentAccountServiceError(
      "This business payment account is not currently active.",
    );
  }

  return {
    id: paymentAccount._id,
    accountName: paymentAccount.accountName,
    bankName: paymentAccount.bankName,
    bankCode: paymentAccount.bankCode,
    accountNumber: decryptBankAccountNumber(
      paymentAccount.accountNumberEncrypted,
    ),
    status: paymentAccount.status,
    createdAt: paymentAccount.createdAt,
    updatedAt: paymentAccount.updatedAt,
  };
};

/**
 * Updates an existing business bank account.
 *
 * The old account remains stored until Paystack confirms
 * the new subaccount details have been updated.
 *
 * If saving the new details in MongoDB fails, the service
 * attempts to restore the previous Paystack bank details.
 */
export const updateBusinessPaymentAccount = async (
  userId: string,
  businessId: string,
  input: BusinessBankAccountInput,
) => {
  const business = await getOwnedBusiness(userId, businessId);

  const paymentAccount = await BusinessPaymentAccountModel.findOne({
    businessId: business._id,
    userId: business.owner,
  }).select("+accountNumberEncrypted");

  if (!paymentAccount) {
    throw new BusinessPaymentAccountServiceError(
      "No payment account exists for this business. Register one first.",
    );
  }

  if (paymentAccount.status !== "active") {
    throw new BusinessPaymentAccountServiceError(
      "This payment account cannot be updated because it is not active.",
    );
  }

  if (!paymentAccount.subaccountCode) {
    throw new BusinessPaymentAccountServiceError(
      "This business does not have a Paystack subaccount. Please contact support.",
    );
  }

  const user = await UserModel.findById(userId).select("name email phone");

  if (!user) {
    throw new BusinessPaymentAccountServiceError(
      "Trader account could not be found.",
    );
  }

  try {
    const verified = await verifyBankAccount(
      input.accountNumber,
      input.bankCode,
    );

    // Encrypt the replacement account before updating Paystack.
    const encryptedAccountNumber = encryptBankAccountNumber(
      input.accountNumber,
    );

    // Keep the old details in case the database save fails.
    const oldAccountNumber = decryptBankAccountNumber(
      paymentAccount.accountNumberEncrypted,
    );

    const oldBankCode = paymentAccount.bankCode;
    const oldBusinessName = business.name;

    await updatePaystackSubaccount(paymentAccount.subaccountCode, {
      businessName: business.name,
      bankCode: verified.bankCode,
      accountNumber: input.accountNumber,
      contactEmail: user.email,
      contactName: user.name,
      ...(user.phone && {
        contactPhone: user.phone,
      }),
    });

    try {
      paymentAccount.accountName = verified.accountName;
      paymentAccount.bankName = verified.bankName;
      paymentAccount.bankCode = verified.bankCode;
      paymentAccount.accountNumberEncrypted = encryptedAccountNumber;
      paymentAccount.accountNumberLast4 = input.accountNumber.slice(-4);

      await paymentAccount.save();
    } catch (databaseError) {
      // Restore the old Paystack settlement account if MongoDB fails.
      try {
        await updatePaystackSubaccount(paymentAccount.subaccountCode, {
          businessName: oldBusinessName,
          bankCode: oldBankCode,
          accountNumber: oldAccountNumber,
          contactEmail: user.email,
          contactName: user.name,
          ...(user.phone && {
            contactPhone: user.phone,
          }),
        });
      } catch {
        throw new BusinessPaymentAccountServiceError(
          "The new account could not be saved, and the previous Paystack account could not be restored. Please contact support immediately.",
        );
      }

      throw databaseError;
    }

    return {
      id: paymentAccount._id,
      accountName: paymentAccount.accountName,
      bankName: paymentAccount.bankName,
      bankCode: paymentAccount.bankCode,
      accountNumberLast4: paymentAccount.accountNumberLast4,
      status: paymentAccount.status,
      updatedAt: paymentAccount.updatedAt,
    };
  } catch (error) {
    if (error instanceof BusinessPaymentAccountServiceError) {
      throw error;
    }

    if (error instanceof PaystackServiceError) {
      throw new BusinessPaymentAccountServiceError(error.message);
    }

    throw error;
  }
};

/**
 * Retrieves bank details required for a customer's direct bank transfer.
 *
 * This is intentionally separate from the owner-only settings method.
 * The customer does not need an OjaHub account to make a transfer.
 *
 * The calling public checkout service must first validate the business
 * and its products before returning these payment instructions.
 */
export const getBusinessBankDetailsForCheckout = async (businessId: string) => {
  validateObjectId(businessId, "business ID");

  const paymentAccount = await BusinessPaymentAccountModel.findOne({
    businessId,
    status: "active",
  }).select("+accountNumberEncrypted");

  if (!paymentAccount) {
    throw new BusinessPaymentAccountServiceError(
      "Bank transfer is not currently available for this business.",
    );
  }

  return {
    accountName: paymentAccount.accountName,
    bankName: paymentAccount.bankName,
    accountNumber: decryptBankAccountNumber(
      paymentAccount.accountNumberEncrypted,
    ),
  };
};
