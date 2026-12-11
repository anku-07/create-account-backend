const Account = require('../models/Account');
const Transaction = require('../models/Transaction');
const AppError = require('../utils/AppError');
const { accountLedger, recordPosting, validateAmount, withPostingTransaction } = require('./postingService');
const { transferToAccountNumber } = require('./transferService');

const formatTransaction = (transaction) => ({
  id: transaction._id,
  fromAccount: transaction.fromAccount,
  toAccount: transaction.toAccount,
  amount: transaction.amount,
  type: transaction.type,
  status: transaction.status,
  createdAt: transaction.createdAt,
  ...(transaction.type === 'transfer' && {
    senderName: transaction.senderName ?? null,
    receiverName: transaction.receiverName ?? null,
  }),
});

const formatTransactionResult = (transaction, account) => ({
  transaction: formatTransaction(transaction),
  account: {
    accountNumber: account.accountNumber,
    balance: account.balance,
    balanceInRupees: Number((account.balance / 100).toFixed(2)),
  },
});

/**
 * Credit the current user's account and save a deposit record in one transaction.
 */
const depositMoney = async (userId, amount) => {
  validateAmount(amount);

  return withPostingTransaction(async (session) => {
    const account = await Account.findOne({ userId }).session(session);

    if (!account) {
      throw new AppError('Bank account not found', 404);
    }

    if (account.status !== 'active') {
      throw new AppError('Only active accounts can receive deposits', 403);
    }

    if (!Number.isSafeInteger(account.balance) || account.balance > Number.MAX_SAFE_INTEGER - amount) {
      throw new AppError('Deposit would exceed the supported balance limit', 409);
    }

    const balanceBefore = account.balance;
    account.balance += amount;
    await account.save({ session });

    const transaction = await recordPosting({
      toAccount: account._id,
      amount,
      type: 'deposit',
    }, { ledgerAccountId: 'system:demo-funding' }, accountLedger(account, balanceBefore), session);

    return formatTransactionResult(transaction, account);
  });
};

const transferMoney = async (userId, toAccountNumber, amount, key) => {
  const { transaction, account } = await transferToAccountNumber(userId, toAccountNumber, amount, key);
  return formatTransactionResult(transaction, account);
};

const parseDate = (value, field) => {
  if (value === undefined) return undefined;

  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const date = new Date(`${value}T00:00:00.000Z`);
    if (Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value) {
      return date;
    }
  }

  throw new AppError(`${field} must be a valid date in YYYY-MM-DD format`, 400);
};

const parsePositiveInteger = (value, field) => {
  if (typeof value !== 'string' || !/^\d+$/.test(value)) {
    throw new AppError(`${field} must be a positive integer`, 400);
  }

  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < 1) {
    throw new AppError(`${field} must be a positive integer`, 400);
  }
  return number;
};

/**
 * List deposits and transfers involving the signed-in user's account.
 */
const getTransactionHistory = async (userId, query) => {
  const { type, startDate, endDate } = query;
  const page = parsePositiveInteger(query.page ?? '1', 'page');
  const limit = parsePositiveInteger(query.limit ?? '20', 'limit');
  const offset = (page - 1) * limit;

  if (limit > 100) {
    throw new AppError('limit cannot exceed 100', 400);
  }
  if (!Number.isSafeInteger(offset)) {
    throw new AppError('page is outside the supported range', 400);
  }
  if (type !== undefined && type !== 'deposit' && type !== 'transfer') {
    throw new AppError('type must be either deposit or transfer', 400);
  }

  const start = parseDate(startDate, 'startDate');
  const end = parseDate(endDate, 'endDate');
  if (start && end && start > end) {
    throw new AppError('startDate must be on or before endDate', 400);
  }

  const account = await Account.findOne({ userId }).select('_id').lean();
  if (!account) {
    throw new AppError('Bank account not found', 404);
  }

  const filter = {
    $or: [{ fromAccount: account._id }, { toAccount: account._id }],
  };
  if (type !== undefined) filter.type = type;
  if (start || end) {
    filter.createdAt = {};
    if (start) filter.createdAt.$gte = start;
    if (end) {
      // The exclusive bound is midnight UTC after the requested end date.
      end.setUTCDate(end.getUTCDate() + 1);
      filter.createdAt.$lt = end;
    }
  }

  const [transactions, total] = await Promise.all([
    Transaction.find(filter).sort({ createdAt: -1, _id: -1 }).skip(offset).limit(limit).lean(),
    Transaction.countDocuments(filter),
  ]);

  return {
    transactions: transactions.map((transaction) => ({
      ...formatTransaction(transaction),
      direction: account._id.equals(transaction.fromAccount) ? 'debit' : 'credit',
    })),
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
  };
};

module.exports = { depositMoney, transferMoney, getTransactionHistory };
