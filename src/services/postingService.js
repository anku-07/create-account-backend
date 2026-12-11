const mongoose = require('mongoose');
const LedgerEntry = require('../models/LedgerEntry');
const Transaction = require('../models/Transaction');
const AppError = require('../utils/AppError');

const validateAmount = (amount) => {
  if (!Number.isSafeInteger(amount) || amount < 1) {
    throw new AppError('Amount must be a positive safe integer in paise', 400);
  }
};

const accountLedger = (account, balanceBefore) => ({
  ledgerAccountId: `account:${account._id}`,
  balanceBefore,
  balanceAfter: account.balance,
});

const withPostingTransaction = (post) => mongoose.connection.transaction(post, {
  readPreference: 'primary',
  readConcern: { level: 'snapshot' },
  writeConcern: { w: 'majority' },
});

// Both callers supply an active session covering their account updates.
const recordPosting = async (details, debit, credit, session) => {
  const transaction = await new Transaction({ ...details, status: 'completed' }).save({ session });
  const entry = { transactionId: transaction._id, createdAt: transaction.createdAt, currency: 'INR' };
  await LedgerEntry.insertMany([
    { ...entry, ...debit, signedAmountMinor: -transaction.amount },
    { ...entry, ...credit, signedAmountMinor: transaction.amount },
  ], { session });
  return transaction;
};

module.exports = { validateAmount, accountLedger, recordPosting, withPostingTransaction };
