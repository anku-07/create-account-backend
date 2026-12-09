# BankFlow account API and integration prompt

## Copy-ready prompt for the frontend developer

> Integrate BankFlow account management into the existing frontend using the API contract below. Reuse the project's authentication, API client and state management. Deliver the account operations and their loading, success and error states. The scope is functional integration only.
>
> On sign-in, load the current user's account. If the server returns `404` with `Bank account not found`, allow the user to create one on request. If creation returns `409`, fetch the existing account. Clear user-specific account data on logout or user change.
>
> Support balance refresh, open-amount and fixed-amount UPI QR generation, and switching between `active` and `blocked`. Use the server's balance and status. Merge partial responses so refreshing the balance or changing status preserves the current QR. Treat a generated QR as a payment request. Deposits, transfers and payment confirmation are outside this integration.
>
> Verify first-time creation, returning-user lookup, duplicate creation, blocked-account reactivation, invalid amounts, expired sessions and recovery from network errors.

## Connection and authentication

The default local API origin is `http://localhost:5000`. For cross-origin browser requests, set the backend's `CLIENT_URL` to the frontend origin. It defaults to `http://localhost:3000`.

All account endpoints identify the user from their access token. For cookie authentication, send `credentials: 'include'` on login, account requests and refresh. On an account `401`, call `POST /api/auth/refresh` with cookies and an empty body, then retry the original request once after a successful refresh. Share concurrent refresh attempts. A missing refresh cookie returns `400`; an expired or revoked refresh token returns `401`. Either requires sign-in. Network and server failures can be retried. For a frontend already using Bearer authentication, the backend accepts `Authorization: Bearer <accessToken>` and accepts a refresh token in the JSON body of the refresh request.

## Account endpoints

Paths below start at the API origin. All five require authentication. Send `Content-Type: application/json` when sending a JSON body.

| User action | Method and path | Request | Successful response |
| --- | --- | --- | --- |
| Open account | `POST /api/accounts` | Empty body | `201` · `data.account` contains Account + QR fields. Starts at zero paise and `active`. |
| Load my account | `GET /api/accounts/me` | No parameters | `200` · `data.account` contains Account + QR fields, with an open amount. |
| Refresh balance | `GET /api/accounts/me/balance` | No parameters | `200` · `data` contains `accountNumber, upiId, balance, balanceInRupees, status`. |
| Generate QR | `GET /api/accounts/me/qr` | Optional query, e.g. `?amount=125.50` in **rupees** | `200` · `data` contains `accountNumber, upiId, upiUri, qrCode`. Omit the amount to let the payer choose. |
| Change status | `PATCH /api/accounts/me/status` | JSON `{"status":"blocked"}` or `{"status":"active"}` | `200` · `data.account` contains Account fields only. Merge the result into the displayed account to retain its QR. |

### Example account response

`GET /api/accounts/me` for a newly opened account returns the following shape. The identifiers are illustrative and the PNG string is abbreviated.

```json
{
  "success": true,
  "data": {
    "account": {
      "id": "677117100000000000000002",
      "userId": "677117100000000000000001",
      "accountNumber": "100012345678",
      "upiId": "asha5678@bankflow",
      "balance": 0,
      "balanceInRupees": 0,
      "status": "active",
      "createdAt": "2025-01-01T10:00:00.000Z",
      "updatedAt": "2025-01-01T10:00:00.000Z",
      "upiUri": "upi://pay?pa=asha5678%40bankflow&pn=Asha&cu=INR",
      "qrCode": "data:image/png;base64,…"
    }
  }
}
```

**Account fields** are the first nine fields above, through `updatedAt`. IDs, the 12-digit account number, UPI ID, status and ISO timestamps are strings. Keep the account number as text. `balance` is an integer in paise, so `12550` displays as ₹125.50. `balanceInRupees` already expresses the same value in rupees. Create and status responses also include a top-level `message`.

**QR fields** are `upiUri` and `qrCode`. Use the returned PNG data URL directly. Validate frontend input as a positive INR amount with at most two decimal places; the backend formats a supplied positive finite amount to two decimals in the URI's `am` parameter. Passing `?amount=125.50` yields `am=125.50`. Leave the input blank for an open amount. Label the displayed QR using the returned URI so editing the input before submitting keeps the previous QR accurately labeled.

Generating or scanning this QR provides payment instructions. This backend has no payment confirmation, deposit, transfer or history endpoint yet. Keep the balance server-sourced and avoid a “payment received” message on QR generation. The backend currently serves account details, balance and QR for both statuses. The user can reactivate a blocked account.

### Error and recovery behavior

Errors normally return `{"success":false,"message":"…"}`. Use the HTTP status for recovery and the message for user feedback.

| Condition | Frontend behavior |
| --- | --- |
| `GET /me` → `404`, message `Bank account not found` | Show **Open account**. A route-level 404 can indicate a bad API URL and belongs in the error state. |
| Create → `409` | Read `GET /api/accounts/me` to recover an account created in another tab or after a lost response. If it is still missing, show the conflict. |
| QR or status → `400` | Keep the last successful data visible and show the message. Examples include `Amount must be a positive number` and `Status must be either active or blocked`. |
| Account call → `401` | Follow the refresh flow above. Show sign-in if the session cannot be renewed. |
| Network failure or `5xx` | Show a retryable error. A failed create response can occur after the account was saved. A fresh account read resolves whether it exists. |

The backend contract is defined by the [account router](../../src/routes/accountRoutes.js), [controller](../../src/controllers/accountController.js), and [service](../../src/services/accountService.js).
