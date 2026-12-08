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
3. **Feature 3: Deposit Money** — ⏳ Planned
   - Deposit Amount, Validate Amount, Update Account Balance, Generate Transaction Record
4. **Feature 4: Money Transfer** — ⏳ Planned
   - Transfer Between Accounts, Check Available Balance, Validate Receiver, Atomic Debit/Credit via MongoDB Transactions (requires Replica Set)
5. **Feature 5: Transaction History** — ⏳ Planned
   - Deposit & Transfer History, Debit/Credit Details, Transaction Status, Date-wise Filtering & Pagination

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
│   │   └── accountService.js       # Account business logic (Feature 2)
│   ├── controllers/
│   │   ├── authController.js       # Auth HTTP handlers
│   │   └── accountController.js    # Account HTTP handlers (Feature 2)
│   ├── routes/
│   │   ├── authRoutes.js           # /api/auth/*
│   │   └── accountRoutes.js        # /api/accounts/* (Feature 2)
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
- **Transactions (Planned):** `{ fromAccount, toAccount, amount (integer paise), type ("deposit" | "transfer"), status ("completed" | "failed") }`

> **Money Precision Rule:** All monetary balances and amounts are stored as **integer paise** (`100` paise = `1` INR) to avoid floating-point rounding bugs. Atomic MongoDB sessions/transactions will be used for money transfers.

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
| `POST` | `/api/transactions/deposit` | Deposit money | Yes | ⏳ Feature 3 |
| `POST` | `/api/transactions/transfer` | Transfer money | Yes | ⏳ Feature 4 |
| `GET` | `/api/transactions` | Transaction history | Yes | ⏳ Feature 5 |

---

## Development Roadmap

1. **Phase 1 — Project Setup:** Node.js, Express, MongoDB connection, folder structure ✅
2. **Phase 2 — Authentication:** Register, login, JWT cookies, protected routes ✅
3. **Phase 3 — Account Management:** Create account, unique account number, balance, status 🚧
4. **Phase 4 — Transactions:** Deposit & money transfer with atomic DB transactions ⏳
5. **Phase 5 — Transaction History:** Filtering, pagination, debit/credit history ⏳
6. **Phase 6 — Testing & Frontend:** Postman testing + React/Next.js integration 🚧
