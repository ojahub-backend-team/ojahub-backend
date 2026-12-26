# OjaHub Backend — Customer Management Module

## Overview

The Customer Management module allows traders to create, manage and monitor their customers.

It provides customer records, customer categorization, purchase history, outstanding balance tracking and customer summary statistics.

## Technology Stack

- Node.js
- TypeScript
- Express.js
- MongoDB
- Mongoose
- Zod validation

## Features

- Create customer records.
- Retrieve all customers.
- Search customers.
- Filter customers by category.
- Retrieve individual customer details.
- Update customer information.
- View customer purchase history.
- Paginate customer records.
- Paginate customer purchase history.
- Track customer outstanding balances.
- Calculate customers' last purchase dates.
- Retrieve customer summary statistics.

## Customer Information

Customer records contain relevant information such as:

- Customer name.
- Phone number.
- Price profile.
- Business association.
- Purchase history.
- Last purchase date.
- Outstanding balance.

Last purchase dates and outstanding balances are calculated using invoice and payment records rather than manually entered by traders.

## Customer Categories

The module supports:

- Retail
- Bulk importer
- Semi-wholesale

## Customer Filters

| Filter | Description |
|---|---|
| `all` | Retrieves all customers |
| `owing` | Retrieves customers with outstanding balances |
| `bulk` | Retrieves bulk importer customers |
| `semi_wholesale` | Retrieves semi-wholesale customers |

## API Endpoints

Base route: `/api/customers`

| Method | Endpoint | Description |
|---|---|---|
| POST | `/` | Create a customer |
| GET | `/` | Retrieve customers |
| GET | `/:customerId` | Retrieve customer details and purchase history |
| PATCH | `/:customerId` | Update customer information |

## Search and Pagination

Customer listing supports searching, filtering and pagination.

Pagination parameters:

- `page`
- `limit`

The API provides pagination information, including:

- Total records.
- Current page.
- Page limit.
- Whether a previous page exists.
- Whether another page exists.

## Customer Details and Purchase History

The customer details endpoint provides information about an individual customer and their related invoices.

It includes:

- Customer information.
- Invoice history.
- Invoice payment statuses.
- Purchase amounts.
- Outstanding balances.
- Customer purchase summary.

Purchase history also supports pagination.

## Customer Summary

The summary provides:

### Owed to You

The total outstanding amount owed by customers.

### Number of Customers

The total number of customers belonging to the business.

### By Price Profile

The distribution of customers across available price profiles.

Summary calculations cover the business independently of the current list filters and pagination.

## Security and Validation

- Session-based authentication.
- Business-level access control.
- Request validation using Zod.
- Validation of customer identifiers.
- Business-specific customer retrieval.
- Structured error handling.
- Pagination limits to prevent excessively large requests.

## Testing

Important Postman test cases include:

- Creating customers.
- Retrieving all customers.
- Retrieving owing customers.
- Filtering bulk importer customers.
- Filtering semi-wholesale customers.
- Searching customers.
- Testing pagination.
- Retrieving customer details.
- Retrieving customer purchase history.
- Updating customer information.
- Checking customer summary statistics.

## Integration

The Customer Management module integrates with:

- **Invoice Management:** Provides customer information when creating invoices and uses invoice records to calculate purchase history and outstanding balances.
- **Customer Payment Management:** Uses payment records to reflect updated customer balances and payment history.