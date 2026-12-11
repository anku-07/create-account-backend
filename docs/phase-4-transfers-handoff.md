# Phase 4 frontend handoff · Fund transfers

Use this contract for the beneficiary manager, transfer confirmation, and transfer receipts in the existing Next.js dashboard. BankFlow moves simulated INR between its own accounts. The general session and local setup instructions are in the [frontend handoff](frontend-handoff.md).

All endpoints require an access session. The frontend Axios base URL already ends in `/api`, so client endpoint constants should use `/beneficiaries` and `/transfers`. Keep `withCredentials: true` and the existing single-request session refresh flow. Send amounts as integer **paise**. Use the existing `parseRupeesToPaise` and `formatRupees` utilities.

## Endpoints

| Method and full path | Request | Success |
| --- | --- | --- |
| `POST /api/beneficiaries` | JSON `{ "accountNumber": "100000000002", "nickname": "Household" }` | `201` with `data.beneficiary` |
| `GET /api/beneficiaries` | No parameters | `200` with `data.beneficiaries`, newest first |
| `DELETE /api/beneficiaries/:id` | Use the saved beneficiary ID | `204` with an empty body |
| `POST /api/transfers` | `Idempotency-Key` header and JSON containing `sourceId`, `beneficiaryId`, `amount`, and optional `note` | `201` for a new transfer or `200` for a replay, both with `data.transfer` and `data.account` |
| `GET /api/transfers/:id` | Use the transaction reference returned as `transfer.id` | `200` with `data.transfer` for the sender or recipient |

JSON responses use the existing `{ "success": true, "data": ... }` or `{ "success": false, "message": "..." }` envelope.

## Beneficiary manager

Collect the 12-digit account number as text and an optional nickname of up to 60 characters after trimming. Omit the nickname to leave it blank. A successful add verifies the account and returns the saved beneficiary. Use the returned masked details in the manager and transfer confirmation. For example, `data.beneficiary` can be:

```json
{
  "id": "677117100000000000000011",
  "nickname": "Household",
  "recipient": {
    "accountLast4": "0002",
    "maskedName": "D*** S***",
    "status": "active"
  },
  "createdAt": "2026-12-11T10:00:00.000Z"
}
```

Display the nickname when present and the masked name and account ending for verification. `maskedName` can be null. If the recipient account no longer exists, the saved item's `recipient` can be null. Keep unavailable or blocked items removable and disable them in the recipient selector. A user can manage only their own saved beneficiaries. Adding their own account returns `400`. An unknown account returns `404` and a duplicate beneficiary returns `409`.

Load the user's saved list once and refresh or update that user's cache after add or remove. Wait for the user to submit the account number before looking it up. The backend permits 10 attempts per signed-in user per fixed UTC minute, including unknown numbers, duplicate adds, and fresh attempts on the legacy direct-account-number endpoint. On `429`, read `Retry-After` in seconds and give the user a countdown or a retry time. The header is exposed for credentialed browser clients.

## Transfer form and confirmation

1. Get the source account from `GET /api/accounts/me` and use `data.account.id` for `sourceId`. The current backend allows one account per user, so select it automatically and display the masked number, status and available balance. Require an active source account.
2. Select a saved beneficiary and show its masked recipient and nickname. Convert the rupee input to positive integer paise and accept a note of up to 140 characters after trimming. The note appears on both parties' receipts. Render it as text.
3. Show the source, recipient, amount and optional note in a confirmation step. Generate a new `crypto.randomUUID()` for that confirmed intent and retain it with the submitted payload until the outcome is resolved. Disable repeat clicks while a request is in flight.
4. Submit the frozen payload and key. Refresh the current balance and transaction history after success. Reuse the existing receipt component where practical, with masked account endings, amount, direction, timestamp, note and reference.

For a ₹125.50 transfer, send the following headers and body.

```http
POST /api/transfers
Content-Type: application/json
Idempotency-Key: ab036eb7-08ce-45fb-9d4c-dc09eb719ffd
```

```json
{
  "sourceId": "677117100000000000000001",
  "beneficiaryId": "677117100000000000000011",
  "amount": 12550,
  "note": "Groceries"
}
```

Example response to the sender:

```json
{
  "success": true,
  "data": {
    "transfer": {
      "id": "677117100000000000000003",
      "amount": 12550,
      "currency": "INR",
      "status": "completed",
      "direction": "debit",
      "sourceAccountLast4": "0001",
      "destinationAccountLast4": "0002",
      "note": "Groceries",
      "createdAt": "2026-12-11T10:00:00.000Z"
    },
    "account": {
      "id": "677117100000000000000001",
      "balance": 5000
    }
  }
}
```

The receipt endpoint returns only `data.transfer`. It returns direction `credit` to the recipient, and `404` to unrelated users. `note` is null when omitted. The POST balance is the sender's balance immediately after the original posting and is preserved on replay. Get the latest balance from the account API after a replay or whenever newer activity may exist.

## Retries, limits and errors

- On a timeout, network failure or `5xx`, show the result as unconfirmed and allow retry with the **same key and identical payload**. A successful replay returns the original reference and balance. Carry the same key through an access-token refresh. Generate a fresh key only for a new, confirmed intent. A new key for an ambiguous attempt can post a second transfer.
- A committed key is scoped to the authenticated sender. Using it with different valid request fields returns `409`. IDs are normalized to lowercase and the optional note is trimmed before comparison. Valid key characters are letters, digits, dot, underscore, colon and hyphen, up to 128 characters.
- The defaults are ₹10,000 per transfer and ₹25,000 per sending account per UTC day. Backend operators can set `TRANSFER_MAX_AMOUNT_PAISE` and `TRANSFER_DAILY_LIMIT_PAISE`. The daily total counts completed outgoing transfers across both transfer routes, including transfers recorded earlier that day. It resets at midnight UTC (05:30 IST). Treat the server as authoritative for configured limits.
- Use the server message to distinguish `409` insufficient funds, limits, and key reuse. Use `400` for invalid IDs, amount, note or self-transfer, `401` for the existing session flow, `403` for blocked accounts, and `404` for an unavailable source, beneficiary, recipient or receipt.

## History and live updates

Use the existing `GET /api/transactions?type=transfer` and notification SSE stream. A Phase 4 receipt's `id` matches the transaction history and notification ID. For new beneficiary transfers the legacy name fields can be null. Use the masked receipt details when available. Older transfers without a Phase 4 receipt can still display their history row. The existing stream delivers committed transfers to the sender and recipient, so the frontend can refresh its balance and invalidate its history cache from the existing notification handler.

The old `POST /api/transactions/transfer` remains available for the current frontend. It still accepts `toAccountNumber` and returns its existing response shape. It shares the transfer and lookup limits. A caller can supply a stable `Idempotency-Key` there as well. Use the new beneficiary routes for the Phase 4 UI.

## Acceptance checks

1. Add a beneficiary, check that the API returns only masked recipient details, and confirm another user cannot list or delete it. Try a duplicate, an unknown number, and a rate-limited lookup.
2. Confirm a ₹125.50 transfer and check that the source loses exactly 12550 paise and the recipient gains 12550 paise. Both parties can open their receipt and an unrelated user gets `404`.
3. Retry the same confirmed request after simulating a lost response. It should return the original reference with only one transfer posted. Change the amount while keeping the key and expect `409`.
4. Verify blocked source/recipient, insufficient funds, self-transfer and per-transfer/day limit states. Confirm history, notifications and balances update after a successful transfer.
5. For backend verification, run `npm run test:transfers` with `BANKFLOW_TEST_MONGO_URI` set to an isolated loopback replica set. The integration suite creates a temporary database and exercises concurrent debits, limits, duplicate keys, receipt access and rollback after an injected final-write error. MongoDB's transaction helper retries supported transaction errors. [MongoDB Node.js transaction guide](https://www.mongodb.com/docs/drivers/node/current/crud/transactions/)

Existing balances and historical transaction IDs remain in place. New postings get balanced ledger entries. Historical postings have no ledger backfill in this release.
