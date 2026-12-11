# BankFlow backend

Express and MongoDB API for the BankFlow banking simulation.

- [Frontend integration handoff](docs/frontend-handoff.md) covers local setup, the general API contract, Next.js integration and acceptance checks.
- [Phase 4 transfers handoff](docs/phase-4-transfers-handoff.md) covers beneficiaries, transfer confirmation, receipts, limits and safe retries.
- [Backend architecture and project context](PROJECT_CONTEXT.md) describes the data model and service behavior.

Run `npm ci`, copy `.env.example` to `.env`, configure a development MongoDB replica set and JWT secrets, then run `npm run dev`. Run `npm test` for the HTTP contract suite. To verify transfers against an isolated local replica set, set `BANKFLOW_TEST_MONGO_URI` and run `npm run test:transfers`.
