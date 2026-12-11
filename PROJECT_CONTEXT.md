# BankFlow Backend — Project Context & Architecture

## Overview
A modular Node.js + Express + MongoDB (Mongoose) digital banking backend (`create-account-backend`) built with CommonJS, JWT authentication (Access + Refresh tokens in `HttpOnly` cookies and Bearer headers), and layered architecture (`routes -> controllers -> services -> models`).

---

## Core Features & Status

1. **Feature 1: Authentication & User Management** — ✅ Completed (Backend & Frontend)
   - User Registration, Login, Password Hashing (`bcryptjs`)
   - JWT Access + Refresh Tokens (`HttpOnly` cookies + Bearer header support, token rotation)
   - Protected Profile & Logout
2. **Feature 2: Bank Account Management** — ✅ Ready
   - Create Bank Account (`POST /api/accounts`)
   - Generate Unique 12-digit Account Number + Unique `upiId` (`<name><last4>@bankflow`) + Scannable QR Code (`qrCode` data URL & `upiUri`)
   - Check Account Details (`GET /api/accounts/me`)
   - Get / Generate Payment QR Code (`GET /api/accounts/me/qr`, supports optional `?amount=500`)
   - Check Available Balance (`GET /api/accounts/me/balance`)
   - Account Status Management (`active` / `blocked`) (`PATCH /api/accounts/me/status`)
3. **Feature 3: Deposit Money** — ✅ Implemented
   - Credit the signed-in user's active account and create a completed deposit record in the same MongoDB transaction.
4. **Feature 4: Money Transfer** — ✅ Implemented
   - Transfer to another active BankFlow account by account number. Check the sender's available balance and save the debit, credit, and transaction record atomically.
5. **Feature 5: Transaction History** — ✅ Implemented
   - List the signed-in user's deposits and transfers with debit or credit direction, transaction status, UTC date filters, and pagination.
6. **Feature 6: Transaction Notifications** — ✅ Implemented
   - Live in-app notifications for deposits and incoming or outgoing transfers. Legacy direct-account-number transfers can include both account holder names.
7. **Phase 4 fund transfers**
   - Saved beneficiaries, masked recipient verification, idempotent transfers, UTC daily limits, balanced ledger postings and participant-only receipts. [Frontend handoff](docs/phase-4-transfers-handoff.md)

---

## Folder Architecture

```text
create-account-backend/
├── src/
│   ├── config/
│   │   └── db.js                   # MongoDB connection
│   ├── models/
│   │   ├── User.js                 # User schema & password hashing
│   │   ├── Account.js              # Bank account schema (Feature 2)
│   │   └── Transaction.js          # Transaction schema (Feature 3+)
│   ├── services/
│   │   ├── authService.js          # Auth business logic
│   │   ├── accountService.js       # Account business logic (Feature 2)
│   │   └── transactionService.js   # Deposits, transfers, and history
│   ├── controllers/
│   │   ├── authController.js       # Auth HTTP handlers
│   │   ├── accountController.js    # Account HTTP handlers (Feature 2)
│   │   └── transactionController.js # Transaction HTTP handlers
│   ├── routes/
│   │   ├── authRoutes.js           # /api/auth/*
│   │   ├── accountRoutes.js        # /api/accounts/* (Feature 2)
│   │   └── transactionRoutes.js    # /api/transactions/*
│   ├── middleware/
│   │   ├── authMiddleware.js       # JWT protect middleware
│   │   └── errorMiddleware.js      # 404 & centralized error handler
│   └── utils/
│       ├── AppError.js             # Custom operational HTTP error
│       ├── authCookies.js          # HttpOnly cookie helpers
│       └── generateToken.js        # JWT sign/verify & SHA-256 hash
├── .env
├── .env.example
├── .gitignore
├── package.json
├── PROJECT_CONTEXT.md
└── server.js                       # Express app & server entry point
```

---

## Database Design

- **Users:** `{ name, email, password (hashed), refreshTokenHash }`
- **Accounts:** `{ userId (ObjectId -> User, unique), accountNumber (12-digit unique string), upiId (unique string), balance (integer paise, default 0), status ("active" | "blocked") }`
- **Transactions:** `{ fromAccount, toAccount, amount (integer paise), type, status, createdAt, updatedAt }`. A deposit has `fromAccount: null`. A transfer records both account IDs. Both are recorded with `status: "completed"` after a successful commit.

> All balances and amounts are stored as **integer paise** (`100` paise = `1` INR). Deposits and transfers require a MongoDB replica set or sharded cluster so the balance updates and transaction records can commit together.

---

## API Endpoints Plan

| Method | Endpoint | Purpose | Auth | Status |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/health` | Health check | No | ✅ Ready |
| `POST` | `/api/auth/register` | Register user | No | ✅ Ready |
| `POST` | `/api/auth/login` | Login user | No | ✅ Ready |
| `POST` | `/api/auth/refresh` | Refresh access token | Cookie/Body | ✅ Ready |
| `POST` | `/api/auth/logout` | Logout & clear cookies | Yes | ✅ Ready |
| `GET` | `/api/auth/profile` | Get logged-in user | Yes | ✅ Ready |
| `POST` | `/api/accounts` | Create bank account, UPI ID & QR code | Yes | ✅ Ready |
| `GET` | `/api/accounts/me` | Get my account details & QR code | Yes | ✅ Ready |
| `GET` | `/api/accounts/me/qr` | Get QR code (optional `?amount=`) | Yes | ✅ Ready |
| `GET` | `/api/accounts/me/balance` | Check available balance | Yes | ✅ Ready |
| `PATCH` | `/api/accounts/me/status` | Update status (`active`/`blocked`) | Yes | ✅ Ready |
| `POST` | `/api/transactions/deposit` | Deposit money | Yes | ✅ Implemented |
| `POST` | `/api/transactions/transfer` | Transfer money | Yes | ✅ Implemented |
| `GET` | `/api/transactions` | Transaction history | Yes | ✅ Implemented |
| `GET` | `/api/notifications` | List recent transaction notifications | Yes | ✅ Implemented |
| `GET` | `/api/notifications/stream` | Stream new transaction notifications | Yes | ✅ Implemented |
| `PATCH` | `/api/notifications/:id/read` | Mark a transaction notification as read | Yes | ✅ Implemented |
| `POST` | `/api/beneficiaries` | Verify and save a beneficiary | Yes | ✅ Implemented |
| `GET` | `/api/beneficiaries` | List owned beneficiaries | Yes | ✅ Implemented |
| `DELETE` | `/api/beneficiaries/:id` | Remove an owned beneficiary | Yes | ✅ Implemented |
| `POST` | `/api/transfers` | Send to a beneficiary with an idempotency key | Yes | ✅ Implemented |
| `GET` | `/api/transfers/:id` | Read a transfer receipt as a participant | Yes | ✅ Implemented |

---

## Development Roadmap

1. **Phase 1 — Project Setup:** Node.js, Express, MongoDB connection, folder structure ✅
2. **Phase 2 — Authentication:** Register, login, JWT cookies, protected routes ✅
3. **Phase 3 — Account Management:** Create account, unique account number, balance, status 🚧
4. **Phase 4 — Transactions:** Atomic deposits and money transfers ✅
5. **Phase 5 — Transaction History:** Filtering, pagination, debit/credit history ✅
6. **Phase 6 — Testing & Frontend:** Postman testing + React/Next.js integration 🚧

## Deposit API

Send `POST /api/transactions/deposit` with the usual access cookie or Bearer token and `Content-Type: application/json`. For a ₹125.50 deposit, send:

```json
{"amount":12550}
```

The server uses the signed-in user's account. A successful request returns `201 Created` with this shape. The balance shown here is for an account that started at zero.

```json
{
  "success": true,
  "message": "Deposit completed successfully",
  "data": {
    "transaction": {
      "id": "677117100000000000000003",
      "fromAccount": null,
      "toAccount": "677117100000000000000002",
      "amount": 12550,
      "type": "deposit",
      "status": "completed",
      "createdAt": "2025-01-01T10:00:00.000Z"
    },
    "account": {
      "accountNumber": "100012345678",
      "balance": 12550,
      "balanceInRupees": 125.5
    }
  }
}
```

| Status | Meaning |
| --- | --- |
| `400` | Amount is missing or is outside the positive safe-integer range. Send a JSON number in paise. |
| `401` | Access token is missing, invalid, or expired. |
| `403` | The account is blocked. |
| `404` | The signed-in user has yet to open an account. |
| `409` | The resulting balance would exceed the supported integer range. |

Start with [transactionRoutes.js](src/routes/transactionRoutes.js), which checks authentication and forwards the request to [transactionController.js](src/controllers/transactionController.js). The controller passes the authenticated user ID and amount to [transactionService.js](src/services/transactionService.js). The service validates the deposit and saves both the account balance and the [transaction record](src/models/Transaction.js) with the same database session.

This endpoint credits the BankFlow ledger directly. Each successful POST adds a deposit. Disable repeated submissions while a request is pending and avoid automatic POST retries after a timeout or connection failure because the first request may have committed.

## Legacy transfer API

New beneficiary-based transfers use the [Phase 4 API](docs/phase-4-transfers-handoff.md).

Send `POST /api/transactions/transfer` with an access cookie or Bearer token and `Content-Type: application/json`. The signed-in user's account is the sender. Send the receiver's 12-digit account number as a string and the amount as a positive safe integer in paise. This request transfers ₹125.50.

```json
{"toAccountNumber":"100087654321","amount":12550}
```

A successful request returns `201 Created` and `message: "Transfer completed successfully"`. The response uses the same shape as the deposit response. Read the reference from `data.transaction.id`. The transaction has `type: "transfer"`, `status: "completed"`, and both account IDs in `fromAccount` and `toAccount`. Read the sender's updated balance from `data.account.balance` in paise or `data.account.balanceInRupees` in rupees.

Show the recipient's account holder name from `data.transaction.receiverName` on the transfer receipt. The API resolves and saves `senderName` and `receiverName` from the two accounts' user records. These fields are also available in transfer history. Transfers saved before this feature return `null` for the names.

| Status | Meaning |
| --- | --- |
| `400` | Invalid amount, invalid receiver account number, or transfer to the sender's own account. |
| `401` | Missing, invalid, or expired access token. |
| `403` | The sender's or receiver's account is blocked. |
| `404` | The sender or receiver account could not be found. |
| `409` | Insufficient sender balance or a balance beyond the supported integer range. |

The [transfer service](src/services/transferService.js) checks both accounts, balances and UTC daily limits inside the database transaction. A failed credit or record write rolls back the debit. Sending the exact available balance is allowed within the configured transfer limits.

An optional `Idempotency-Key` makes a repeated legacy request with the same payload return its original result. For a request submitted without a key, keep a single submission in flight and reconcile the balance and history after an ambiguous response before submitting again.

## Transaction history API

Send `GET /api/transactions` with an access cookie or Bearer token. The API lists transactions involving the signed-in user's account, newest first. An account can read its history while active or blocked.

| Optional query | Meaning |
| --- | --- |
| `type` | `deposit` or `transfer`. Omit to list both. |
| `startDate` | First day to include, in `YYYY-MM-DD` format (UTC). |
| `endDate` | Last day to include, in `YYYY-MM-DD` format (UTC). |
| `page` | Positive integer, starting at 1. Defaults to 1. |
| `limit` | Page size from 1 to 100. Defaults to 20. |

For example, `GET /api/transactions?type=transfer&startDate=2025-01-01&endDate=2025-01-31&page=1&limit=20` lists January transfers. Either date can be used by itself. To list a single day, use the same value for both dates.

A successful request returns `200 OK`. The example shows an outgoing transfer for ₹125.50.

```json
{
  "success": true,
  "data": {
    "transactions": [
      {
        "id": "677117100000000000000003",
        "fromAccount": "677117100000000000000001",
        "toAccount": "677117100000000000000002",
        "amount": 12550,
        "type": "transfer",
        "status": "completed",
        "createdAt": "2025-01-15T10:00:00.000Z",
        "direction": "debit"
      }
    ],
    "pagination": {"page": 1, "limit": 20, "total": 1, "totalPages": 1}
  }
}
```

`amount` is a positive integer in paise. Use `direction` to display a debit or credit. Outgoing transfers are debits. Incoming transfers and deposits are credits, and deposits have `fromAccount: null`. The account references are internal IDs. The deposit and transfer APIs record successful operations with `status: "completed"`.

Invalid filters return `400`, a missing or invalid session returns `401`, and a user who has yet to open an account gets `404`. A valid request with no matching rows returns `200` with an empty `transactions` array.

## Transaction notifications API

All three endpoints use the existing cookie or Bearer authentication. Each completed deposit or transfer generates a notification from the committed transaction record. The sender and receiver of a transfer get their own view of the same event and have independent read status. Users without a bank account get an empty notification list.

`GET /api/notifications` returns the latest 50 notifications, newest first, in `data.notifications`. Here is an example item for a transfer of ₹125.50.

```json
{
  "id": "677117100000000000000003",
  "type": "transfer",
  "direction": "credit",
  "title": "Money received",
  "amount": 12550,
  "senderName": "Asha Sharma",
  "receiverName": "Dev Singh",
  "createdAt": "2025-01-15T10:00:00.000Z",
  "readAt": null
}
```

Deposits have title `Deposit credited` and direction `credit`. Incoming transfers have title `Money received` and direction `credit`. Outgoing transfers have title `Money sent` and direction `debit`. Account holder names can be null for deposits and older transfers. The amount is in paise and `readAt: null` indicates an unread notification.

Send `PATCH /api/notifications/:id/read` with an empty body. The API returns the updated item in `data.notification` and preserves the original read time on repeated calls. An invalid ID returns `400`. An unknown ID or one belonging to another account returns `404`.

### Live notification stream

Open `GET /api/notifications/stream` after the signed-in user has a BankFlow account. It returns `text/event-stream` using Server-Sent Events (SSE). Each notification uses the same JSON shape as the saved list.

| SSE event | Frontend action |
| --- | --- |
| `ready` | Fetch `GET /api/notifications` to load saved notifications and recover any transactions completed while disconnected. |
| `notification` | Upsert the item by `id`. Show a toast for a new ID and refresh the account balance. |

For cookie auth, open the stream with `new EventSource(apiOrigin + '/api/notifications/stream', { withCredentials: true })`. For Bearer auth, use a fetch-based SSE client that sends the `Authorization` header. Merge the list and stream by ID so a credit that appears in both paths produces one item. Mark an item read after the user opens it using the existing PATCH endpoint.

A stream ends when its access token expires or after 15 minutes, whichever comes first. On disconnect, let a transient error reconnect with backoff. If authentication has expired, refresh through the existing session flow and reopen the stream. Close it on logout or account changes. Reconcile the latest 50 items on each `ready` event. The stream emits new transactions as they commit and uses MongoDB change streams, so it shares the existing replica set or sharded cluster requirement.

For receipts on `/api/transfers`, use the masked account endings. Use `receiverName` on the legacy transfer receipt and in outgoing notifications when present. Use `senderName` on incoming notifications when present.
