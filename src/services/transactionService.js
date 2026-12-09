const mongoose = require('mongoose');
const Account = require('../models/Account');
const Transaction = require('../models/Transaction');
const User = require('../models/User');
const AppError = require('../utils/AppError');

const validateAmount = (amount) => {
  if (!Number.isSafeInteger(amount) || amount < 1) {
    throw new AppError('Amount must be a positive safe integer in paise', 400);
  }
};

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

  return mongoose.connection.transaction(async (session) => {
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

    account.balance += amount;
    await account.save({ session });

    // If saving the record fails, MongoDB also rolls back the balance update.
    const transaction = await new Transaction({
      toAccount: account._id,
      amount,
      type: 'deposit',
      status: 'completed',
    }).save({ session });

    return formatTransactionResult(transaction, account);
  });
};

/**
 * Move an amount in paise from the current user's account to another account.
 */
const transferMoney = async (userId, toAccountNumber, amount) => {
  validateAmount(amount);

  if (typeof toAccountNumber !== 'string' || !/^\d{12}$/.test(toAccountNumber)) {
    throw new AppError('Receiver account number must be a 12-digit string', 400);
  }

  return mongoose.connection.transaction(async (session) => {
    const sender = await Account.findOne({ userId }).session(session);

    if (!sender) {
      throw new AppError('Bank account not found', 404);
    }

    if (sender.status !== 'active') {
      throw new AppError('Only active accounts can send transfers', 403);
    }

    if (sender.accountNumber === toAccountNumber) {
      throw new AppError('Cannot transfer money to your own account', 400);
    }

    const receiver = await Account.findOne({ accountNumber: toAccountNumber }).session(session);

    if (!receiver) {
      throw new AppError('Receiver account not found', 404);
    }

    if (receiver.status !== 'active') {
      throw new AppError('Only active accounts can receive transfers', 403);
    }

    if (!Number.isSafeInteger(sender.balance)) {
      throw new AppError('Sender balance is outside the supported range', 409);
    }

    if (sender.balance < amount) {
      throw new AppError('Insufficient balance', 409);
    }

    if (!Number.isSafeInteger(receiver.balance) || receiver.balance > Number.MAX_SAFE_INTEGER - amount) {
      throw new AppError('Transfer would exceed the receiver balance limit', 409);
    }

    const holders = await User.find({ _id: { $in: [sender.userId, receiver.userId] } })
      .select('name')
      .session(session)
      .lean();
    const senderHolder = holders.find((holder) => holder._id.equals(sender.userId));
    const receiverHolder = holders.find((holder) => holder._id.equals(receiver.userId));
    if (!senderHolder || !receiverHolder) {
      throw new AppError('Account holder not found', 404);
    }

    sender.balance -= amount;
    receiver.balance += amount;

    // All three writes use the same session, so they commit or roll back together.
    await sender.save({ session });
    await receiver.save({ session });
    const transaction = await new Transaction({
      fromAccount: sender._id,
      toAccount: receiver._id,
      senderName: senderHolder.name,
      receiverName: receiverHolder.name,
      amount,
      type: 'transfer',
      status: 'completed',
    }).save({ session });

    return formatTransactionResult(transaction, sender);
  });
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
