# OjaHub Backend — Customer Payment Module

## Overview

The Customer Payment module manages payments made by customers against invoices in OjaHub.

It supports cash and POS payments recorded by traders, online payments through Paystack, transaction verification, payment history and receipt generation.

## Technology Stack

- Node.js
- TypeScript
- Express.js
- MongoDB
- Mongoose
- Paystack
- Zod validation

## Features

- Record cash payments.
- Record POS payments.
- Initiate online payment checkout.
- Verify Paystack transactions.
- Handle Paystack webhook notifications.
- Retrieve payment details.
- Retrieve invoice payment history.
- Update invoice balances after successful payments.
- Generate payment receipts.
- Retrieve receipt details.
- Support PDF receipt access and receipt sharing.

## Supported Payment Methods

| Method | Description |
|---|---|
| `cash` | Payment recorded by the trader |
| `pos` | POS payment recorded by the trader |
| `transfer` | Transfer payment handled through the verification flow |

## Payment Statuses

- `pending`
- `pending_confirmation`
- `success`
- `failed`
- `abandoned`

## API Endpoints

Base route: `/api/customer-payments`

| Method | Endpoint | Description |
|---|---|---|
| POST | `/record` | Record cash or POS payment |
| POST | `/checkout/:token` | Initiate public payment checkout |
| POST | `/verify` | Verify payment |
| GET | `/invoices/:invoiceId/history` | Retrieve invoice payment history |
| GET | `/:paymentId` | Retrieve payment details |
| GET | `/receipt/:token` | Retrieve receipt |
| GET | `/receipt/:token/pdf` | Retrieve PDF receipt |
| GET | `/receipt/:token/share` | Retrieve receipt sharing information |

## Payment Processing

### Cash and POS Payments

The trader records cash or POS payments against an invoice.

The system saves the payment and updates the invoice's paid and outstanding balances.

### Online Payments and Transfers

Online payments are processed through Paystack.

The payment flow involves:

1. Initiating the payment.
2. Customer completing the payment process.
3. Verifying the transaction.
4. Processing verified payment notifications.
5. Updating the payment record and invoice balance after successful verification.

Unverified transfers must not be treated as successful payments.

## Receipts

The module provides receipt functionality after successful payment processing.

Receipt information includes:

- Business and payment details.
- Amount paid.
- Payment date.
- Payment reference.
- Receipt access and sharing options.

## Security

- Session-based authentication for protected trader operations.
- Business-level access control.
- Request validation.
- Rate limiting on sensitive public endpoints.
- Paystack transaction verification.
- Paystack webhook signature verification.
- Secure receipt access tokens.
- Payment status checks to prevent unverified payments from updating invoice balances.

## Testing

Important Postman test cases include:

- Recording cash payments.
- Recording POS payments.
- Retrieving payment details.
- Retrieving invoice payment history.
- Initiating online checkout.
- Verifying successful and failed payments.
- Testing webhook signature validation.
- Retrieving receipt details.
- Retrieving PDF receipts.
- Testing invalid receipt tokens.

## Environment Variables

The module uses the application's configured MongoDB, session and Paystack environment variables.

```env
PAYSTACK_SECRET_KEY=your_paystack_secret_key
CLIENT_URL=your_frontend_url
```

Never commit actual credentials or secrets to GitHub.

## Integration

The Customer Payment module integrates with:

- **Invoice Management:** Updates invoice paid and outstanding balances.
- **Customer Management:** Contributes to customer purchase and outstanding balance information.