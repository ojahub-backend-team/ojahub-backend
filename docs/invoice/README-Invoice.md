# OjaHub Backend — Invoice Management Module

## Overview

The Invoice Management module allows traders to create, review, send and manage customer invoices.

It supports draft invoices, credit sales, payment tracking, outstanding balances, invoice checkout links and invoice summary statistics.

## Technology Stack

- Node.js
- TypeScript
- Express.js
- MongoDB
- Mongoose
- Zod validation

## Features

- Create invoice drafts.
- Update invoice drafts.
- Review invoices before sending.
- Create and send invoices.
- Retrieve all invoices.
- Search and filter invoices.
- Paginate invoice records.
- Retrieve individual invoice details.
- Resend invoice payment links.
- Send payment reminders.
- Record credit sales using Book Me Down.
- Track paid and outstanding balances.
- Maintain invoice activity history.
- Retrieve invoice summary statistics.
- Provide public invoice checkout information.

## Invoice Statuses

| Status | Description |
|---|---|
| `draft` | Invoice has been saved but not sent |
| `open` | Invoice has been sent and is available for payment |
| `cancelled` | Invoice has been cancelled |

## Payment Statuses

| Status | Description |
|---|---|
| `unpaid` | No payment has been received |
| `partially_paid` | Some payment has been received |
| `paid` | The invoice has been fully paid |

## API Endpoints

Base route: `/api/invoices`

The invoice route group supports:

- Creating invoices.
- Creating and updating invoice drafts.
- Reviewing invoices.
- Retrieving invoice lists.
- Retrieving invoice details.
- Resending invoices.
- Sending payment reminders.
- Booking credit sales.
- Retrieving invoice summaries.
- Public checkout.

### Public Checkout

```http
GET /api/invoices/checkout/:token
```

This endpoint allows customers to retrieve invoice details using a valid payment link without trader authentication.

## Invoice Creation and Sending

The invoice workflow includes:

1. The trader selects a customer.
2. The trader adds products and quantities.
3. The system calculates invoice amounts using the applicable price profile.
4. The trader reviews the invoice.
5. The invoice can be saved as a draft or sent.
6. When sent, the system generates a payment link and updates the invoice accordingly.

Draft creation does not deduct stock or generate a checkout link.

When an invoice is sent, stock deductions and invoice updates are handled through the appropriate transaction logic.

## Book Me Down — Credit Sales

The Book Me Down feature allows traders to record sales where customers will pay later.

The system:

- Records the sale as a credit sale.
- Keeps the invoice open.
- Records the outstanding amount.
- Makes the invoice available for subsequent payment recording.
- Maintains the invoice activity history.

## Payment Tracking

The module tracks:

- Total invoice amount.
- Amount paid.
- Outstanding amount.
- Payment status.
- Invoice activity history.

Payment records from the Customer Payment module are used to keep invoice balances updated.

## Checkout Link Security

New invoice checkout links use randomly generated seven-character alphanumeric tokens.

Security measures include:

- Cryptographically secure token generation.
- SHA-256 hashing before database storage.
- Duplicate-token checks.
- Unique database index protection.
- Seven-day token expiry.
- Rate limiting on public checkout requests.

Previously generated 64-character hexadecimal tokens remain supported for compatibility.

## Invoice Summary

The invoice summary provides:

### Received Today

Successful payments received during the current business day.

### Verified Transfers Today

Transfers successfully verified during the current business day.

### Cash and POS Today

Successful cash and POS payments recorded during the current business day.

Daily summary calculations use the Africa/Lagos timezone.

## Search and Pagination

Invoice listing supports filtering, searching and pagination.

Pagination parameters include:

- `page`
- `limit`

The API returns pagination information to support efficient retrieval of invoice records.

## Security and Validation

- Session-based authentication.
- Business-level authorization.
- Active subscription checks on protected invoice operations.
- Zod request validation.
- Rate limiting on sensitive endpoints.
- Secure checkout token generation and hashing.
- Checkout token expiry.
- Database transactions for operations requiring consistent stock and invoice updates.
- Structured error handling.

## Testing

Important Postman test cases include:

- Creating invoice drafts.
- Updating invoice drafts.
- Reviewing invoices.
- Sending invoices.
- Retrieving invoices.
- Testing invoice pagination.
- Retrieving invoice details.
- Resending invoice payment links.
- Sending payment reminders.
- Booking credit sales.
- Testing public checkout.
- Testing invalid and expired checkout tokens.
- Verifying invoice paid and outstanding balances.
- Retrieving invoice summary statistics.

## Integration

The Invoice Management module integrates with:

- **Customer Management:** Associates invoices with customers and provides purchase history and outstanding balances.
- **Customer Payment Management:** Receives payment updates and maintains accurate invoice balances.

