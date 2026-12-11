# BankFlow frontend handoff

BankFlow is a banking simulation. The Express API and Next.js frontend live in the `create-account-backend` and `create-account` repositories. The API supports registration, sign-in, profile, one bank account per user, balance and status, UPI-format QR requests, simulated deposits, internal transfers, transaction history and live notifications.

For the beneficiary manager, confirmation screen and receipt APIs, use the [Phase 4 transfers handoff](phase-4-transfers-handoff.md).

## Run locally

1. Use Node.js 24, or a compatible version supported by both repositories. In the backend, run `npm ci` and copy `.env.example` to `.env`.
2. Set `MONGO_URI` to a development MongoDB replica set or sharded cluster. Deposits and transfers use database transactions. Live notifications use MongoDB change streams. [MongoDB transactions](https://www.mongodb.com/docs/manual/core/transactions-production-consideration/) · [MongoDB change streams](https://www.mongodb.com/docs/manual/changeStreams/)
3. Set distinct development values for `JWT_SECRET` and `JWT_REFRESH_SECRET`. Keep them and `MONGO_URI` in the backend environment. The default API origin is `http://localhost:5000`. Run `npm run dev` in the backend. Open `http://localhost:5000/health` and check for `{"success":true,"status":"ok","message":"Server is running"}`.
4. Set the backend's `CLIENT_URL` to the frontend's exact browser origin, normally `http://localhost:3000`. The backend accepts comma-separated origins. Use `localhost` consistently for both browser URLs during local development.
5. In the frontend, set `NEXT_PUBLIC_API_URL=http://localhost:5000/api`. The existing Axios endpoints append paths such as `/accounts/me` to this base URL. Run `yarn install --frozen-lockfile` and `yarn dev` from the frontend repo. Check the dashboard through `http://localhost:3000`.

Use `withCredentials: true` in Axios or `credentials: "include"` with `fetch`, including for registration, sign-in, refresh and logout. Development auth cookies use `HttpOnly; SameSite=Lax`. Production uses `HttpOnly; Secure; SameSite=None` and requires HTTPS. Check cookie and SSE behavior on the deployed browser origins. Browser policies can block third-party cookies even when CORS is configured correctly. [MDN credentialed CORS requests](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS#requests_with_credentials)

## Contract conventions

- Paths below are relative to the API **origin** and include `/api`. Send `Content-Type: application/json` for JSON bodies.
- JSON success responses use `{ "success": true, "data": ... }` where shown below. Some also include a human-readable `message`. The health and logout responses have their own shapes.
- JSON errors use `{ "success": false, "message": "..." }`. Development can include `stack`. Use the HTTP status for handling and the message for user feedback. The current missing-account screen specifically depends on `404` with `Bank account not found`.
- Store account numbers and IDs as strings. Account numbers contain 12 digits. IDs are MongoDB identifiers and timestamps are ISO 8601 strings.
- `amount` for deposits, transfers, history and notifications, and `balance` everywhere, are integer **paise**. ₹125.50 is `12550`. Convert input by splitting the rupee and fractional digits and padding to two places, as in `utils/parseRupees.ts`. Use integer paise as the source of truth. `balanceInRupees` is a display convenience. The QR query parameter `amount` takes **rupees**.

## Authentication and profile

| Method and path | Request | Success |
| --- | --- | --- |
| `GET /health` | Public | `200` · `{ success, status: "ok", message }` |
| `POST /api/auth/register` | JSON `{ name, email, password }` | `201` · `data: { user, accessToken, refreshToken }` and sets both cookies |
| `POST /api/auth/login` | JSON `{ email, password }` | `200` · `data: { user, accessToken, refreshToken }` and sets both cookies |
| `POST /api/auth/refresh` | Refresh cookie with an empty body, or JSON `{ refreshToken }` for token clients | `200` · `data: { accessToken, refreshToken }` and sets both cookies |
| `GET /api/auth/profile` | Access session | `200` · `data: { user }` |
| `POST /api/auth/logout` | Access session, empty body | `200` · `{ success: true, message: "Logged out successfully" }` and clears both cookies |

`user` contains `id, name, email, createdAt, updatedAt`. Registration expects string fields, a trimmed name of 2–100 characters, a valid email and a password of at least 6 characters. The API lowercases and trims email. Missing or invalid input returns `400`, a duplicate email returns `409`, and invalid login credentials return `401`.

- The Next.js client uses cookies and can ignore the token strings in JSON. Token clients can send `Authorization: Bearer <accessToken>` on protected requests. When both are present, the header takes precedence. For refresh, the cookie takes precedence over the JSON token.
- On a protected request's `401`, call refresh and retry the original request once after success. Share one refresh request among calls in the same browser tab. A refresh `400` (token missing), refresh `401` (expired, invalid or revoked), or a second protected `401` calls for sign-in. Treat a refresh timeout or server error as retryable session verification.
- Defaults are 15 minutes for access and 7 days for refresh. Cookie ages are fixed to those defaults in `src/utils/authCookies.js`. The backend keeps one current refresh-token hash per user. Other sign-ins and concurrent refreshes across tabs can invalidate a session.
- On logout, close the notification stream, clear user-scoped caches and return to sign-in. The frontend refreshes once if the logout request encounters an expired access session. The backend revokes the stored refresh token and clears the browser cookies on successful logout. An already issued access token keeps its original expiry.

## Bank accounts

All paths require an access session. A user can open one account. New accounts start `active` with a balance of zero.

| Method and path | Request | Success |
| --- | --- | --- |
| `POST /api/accounts` | Empty body | `201` · `data.account` with account and QR fields |
| `GET /api/accounts/me` | No parameters | `200` · `data.account` with account and an open-amount QR |
| `GET /api/accounts/me/balance` | No parameters | `200` · `data: { accountNumber, upiId, balance, balanceInRupees, status }` |
| `GET /api/accounts/me/qr` | Optional `?amount=125.50` in rupees. Omit for open amount. | `200` · `data: { accountNumber, upiId, upiUri, qrCode }` |
| `PATCH /api/accounts/me/status` | JSON `{ "status": "blocked" }` or `{ "status": "active" }` | `200` · `data.account` with the core account fields |

Core account fields are `id, userId, accountNumber, upiId, balance, balanceInRupees, status, createdAt, updatedAt`. The QR fields are `upiUri` and `qrCode`. Render the QR as an image from the returned `data:image/png;base64,...` URL. A fixed-amount URI contains `am` formatted to two decimal places. Label the displayed QR using the returned URI so the amount still matches when the input changes.

Fetch `/api/accounts/me` after sign-in. Show **Open account** on a `404 Bank account not found`. After create returns `409`, times out or returns `5xx`, read the account again before attempting creation. Merge partial responses into cached account details so a balance refresh or status update preserves the current QR. An explicit account-details fetch returns a fresh open-amount QR.

The balance, QR and details endpoints work for active and blocked accounts. Users can reactivate their own account. Invalid status or a nonpositive or nonfinite QR amount returns `400`. Missing accounts return `404`. The QR encodes payment instructions only. The API has no payment provider callback or QR settlement endpoint. Scanning it leaves the simulated balance unchanged.

## Deposits and transfers

| Method and path | JSON body | Success |
| --- | --- | --- |
| `POST /api/transactions/deposit` | `{"amount":12550}` | `201` · `Deposit completed successfully` |
| `POST /api/transactions/transfer` | `{"toAccountNumber":"100087654321","amount":12550}` | `201` · `Transfer completed successfully` |

Both require an access session and a positive safe integer `amount` in paise. The signed-in account is the deposit destination or transfer sender. The legacy transfer endpoint accepts another active BankFlow account's 12-digit number. Both transfer endpoints share the configured per-transfer and UTC daily limits. Each new posting saves the balance change, transaction and balanced ledger entries together.

On success, read `data.account.balance` for the updated balance of the signed-in account and `data.transaction.id` for the receipt reference. `fromAccount` and `toAccount` are internal account IDs. Deposits have `fromAccount: null` and omit the name fields. Transfers include `senderName` and `receiverName`. Older transfers can return `null` names. The success response for a transfer looks like this.

```json
{
  "success": true,
  "message": "Transfer completed successfully",
  "data": {
    "transaction": {
      "id": "677117100000000000000003",
      "fromAccount": "677117100000000000000001",
      "toAccount": "677117100000000000000002",
      "amount": 12550,
      "type": "transfer",
      "status": "completed",
      "createdAt": "2026-12-01T10:00:00.000Z",
      "senderName": "Asha Sharma",
      "receiverName": "Dev Singh"
    },
    "account": {
      "accountNumber": "100012345678",
      "balance": 5000,
      "balanceInRupees": 50
    }
  }
}
```

| Status | Handling |
| --- | --- |
| `400` | Show validation feedback for an invalid amount, malformed recipient number or transfer to the sender's own account. |
| `401` | Follow the session refresh flow. The route rejected the request before the write handler. |
| `403` | Show the message identifying the blocked account. Only active accounts can deposit, send or receive a transfer. |
| `404` | Show the missing-account message. Offer account creation if the signed-in user's account is missing. A transfer can also report a missing recipient or account holder. |
| `409` | Show the server reason, such as insufficient funds, a transfer limit, a balance limit or a conflicting idempotency key. |
| `429` | The legacy transfer used its recipient lookup allowance. Show a retry time from `Retry-After`. |
| Timeout, network error or `5xx` | Show the payment as unconfirmed, read the balance, and direct the user to transaction history before submitting again. |

Keep at most one submission pending. Each successful deposit POST creates a new posting. The legacy transfer endpoint accepts an optional `Idempotency-Key`, and the Phase 4 transfer endpoint requires it. If a write without a key has an ambiguous result, reload the balance and history before submitting again.

## Transaction history

`GET /api/transactions` requires an access session. Active and blocked accounts can read their history. A user without an account gets `404 Bank account not found`.

| Query parameter | Contract |
| --- | --- |
| `type` | Optional `deposit` or `transfer` |
| `startDate`, `endDate` | Optional inclusive UTC dates in `YYYY-MM-DD`. Either date works on its own. |
| `page` | Positive integer, defaults to `1` |
| `limit` | Integer from `1` to `100`, defaults to `20` |

To fetch December transfers through the 11th, use `GET /api/transactions?type=transfer&startDate=2026-12-01&endDate=2026-12-11&page=1&limit=20`.

The `200` response contains `data: { transactions, pagination }`. Each row has the same transaction fields as a receipt plus `direction: "debit" | "credit"`. Order is newest first, with ID as the tie breaker. Pagination has `{ page, limit, total, totalPages }`. An empty result returns an empty array. `totalPages` is zero when `total` is zero. Invalid filters return `400`.

Use a minus sign and **To** `receiverName` for an outgoing transfer. Use a plus sign and **From** `senderName` for an incoming transfer. Deposits are credits. Keep the reference visible if the counterparty name is unavailable. Reset the page to 1 when filters change.

## Notifications and live updates

| Method and path | Behavior |
| --- | --- |
| `GET /api/notifications` | `200` · `data.notifications`, up to the latest 50 completed events, newest first. Returns an empty array if the user has no account. |
| `PATCH /api/notifications/:id/read` | Empty body. `200` · `data.notification`. The same request preserves the first `readAt`. Invalid ID returns `400`. Unavailable or unowned notification returns `404`. |
| `GET /api/notifications/stream` | `200 text/event-stream` with `ready` and `notification` events. Without an account, returns `404 Bank account not found`. |

All three require an access session. A notification ID is the underlying transaction ID. The sender and recipient of a transfer share that ID and have independent read timestamps. Use `readAt: null` for the unread badge and count the loaded items.

```json
{
  "id": "677117100000000000000003",
  "type": "transfer",
  "direction": "debit",
  "title": "Money sent",
  "amount": 12550,
  "senderName": "Asha Sharma",
  "receiverName": "Dev Singh",
  "createdAt": "2026-12-01T10:00:00.000Z",
  "readAt": null
}
```

The recipient sees `direction: "credit"` and `title: "Money received"`. Deposits have `direction: "credit"` and `title: "Deposit credited"`. Both names may be null. Use the same amount signs and counterparty labels as history.

Open one stream after loading the user's account. The cookie client creates `new EventSource(apiOrigin + "/api/notifications/stream", { withCredentials: true })`. A Bearer client can use a fetch-based SSE reader with an `Authorization` header. [MDN EventSource constructor](https://developer.mozilla.org/en-US/docs/Web/API/EventSource/EventSource)

- On `ready`, reload the list and balance. This also covers work committed while disconnected.
- On `notification`, merge by `id`, retain a read timestamp already acknowledged, show one toast per new event and refresh the account balance. The event JSON matches a list item.
- The server sends heartbeat comments about every 15 seconds and ends a stream at access-token expiry or 15 minutes, whichever comes first. Reconnect with backoff. Native EventSource hides the HTTP status, so use a credentialed list or profile request to recover an expired session before reconnecting. Close the stream on logout, unmount or account change.

## Frontend code map

| Screen or flow | Entry point in `create-account` | API client |
| --- | --- | --- |
| Registration, sign-in, profile, logout | `app/(auth)/`, `app/dashboard/profile/`, `components/common-layouts/` | `api/services/auth.service.ts`, `api/axios/with-session-refresh.ts` |
| Account overview, creation, balance, QR and status | `app/dashboard/accounts/`, `app/dashboard/create-account/`, `components/AccountUIComponents/` | `api/services/account.service.ts`, `hooks/account/` |
| Deposit, transfer, receipt and history | `app/dashboard/deposit/`, `app/dashboard/transfers/`, `app/dashboard/transactions/` | `api/services/transaction.service.ts`, `components/TransactionUIComponents/` |
| Notification bell, unread count and reconnect | `components/NotificationUIComponents/` | `api/services/notification.service.ts`, `hooks/notifications/` |

The backend routes live in `src/routes/`. The controllers define HTTP status and response envelopes, the services hold the business rules, and the MongoDB models store users, accounts and transactions. The server connects to MongoDB before listening. `npm test` runs HTTP contract tests with mocked persistence and services.

## Acceptance checks

1. Register or sign in, reload and confirm the profile is restored. Expire access and verify one successful refresh. Expire access again, sign out and confirm the redirect and cache clearing. Exercise a revoked refresh token and confirm the return to sign-in.
2. Open one account and verify zero balance, a 12-digit account number and an open-amount QR. Generate a ₹125.50 QR, refresh the balance and confirm the current QR is preserved by the partial update. Block and reactivate the account.
3. Deposit ₹125.50 and verify the ledger amount is `12550`, a reference is displayed and the balance survives reload. Using a second test account, transfer ₹25.50 and verify the sender and recipient balances, transfer receipt and history rows. Check self-transfer, insufficient funds and blocked-account errors.
4. Open both accounts in separate browser sessions. Check that the sender sees a debit with the recipient's name and the receiver sees a credit with the sender's name. Open a notification in one session and verify that only its own read status changes. Disconnect and reconnect while a transaction completes and confirm the list reconciles without duplicate rows.
5. Simulate a lost deposit or transfer response. Check that the client reloads the balance, shows an unconfirmed result, links to history and sends no duplicate POST. Run browser checks against the development replica set for transactions, cookies and SSE.
