const { createHash } = require('node:crypto');
const mongoose = require('mongoose');
const getTransferLimits = require('../config/transferLimits');
const Account = require('../models/Account');
const Beneficiary = require('../models/Beneficiary');
const Transaction = require('../models/Transaction');
const Transfer = require('../models/Transfer');
const User = require('../models/User');
const AppError = require('../utils/AppError');
const { consumeLookup } = require('./beneficiaryService');
const { accountLedger, recordPosting, validateAmount, withPostingTransaction } = require('./postingService');

const validateIdempotencyKey = (key) => {
  if (typeof key !== 'string' || !/^[A-Za-z0-9._:-]{1,128}$/.test(key)) {
    throw new AppError('A valid Idempotency-Key header is required', 400);
  }
};

const fingerprint = (fields) => createHash('sha256').update(JSON.stringify(fields)).digest('hex');

const findReplay = async (actorId, key, requestFingerprint, session = null) => {
  if (!key) return null;
  const record = await Transfer.findOne({ actorId, idempotencyKey: key }).read('primary').session(session).lean();
  if (!record) return null;
  if (record.requestFingerprint !== requestFingerprint) {
    throw new AppError('Idempotency key was already used with a different transfer request', 409);
  }
  return { record, replayed: true };
};

const resolveRecipient = async (userId, sender, { beneficiaryId, toAccountNumber }, session) => {
  let filter = { accountNumber: toAccountNumber };
  if (beneficiaryId) {
    const beneficiary = await Beneficiary.findOne({ _id: beneficiaryId, ownerId: userId }).session(session).lean();
    if (!beneficiary) throw new AppError('Beneficiary not found', 404);
    filter = { _id: beneficiary.recipientAccountId };
  } else if (sender.accountNumber === toAccountNumber) {
    throw new AppError('Cannot transfer money to your own account', 400);
  }

  const recipient = await Account.findOne(filter).session(session).lean();
  if (!recipient) throw new AppError('Receiver account not found', 404);
  if (recipient._id.equals(sender._id)) throw new AppError('Cannot transfer money to your own account', 400);
  if (recipient.status !== 'active') throw new AppError('Only active accounts can receive transfers', 403);
  return recipient;
};

const debitSender = async (sender, userId, amount, dailyLimit, postedAt, session) => {
  if (!Number.isSafeInteger(sender.balance)) {
    throw new AppError('Sender balance is outside the supported range', 409);
  }
  if (sender.balance < amount) throw new AppError('Insufficient balance', 409);
  const startOfDay = new Date(postedAt);
  startOfDay.setUTCHours(0, 0, 0, 0);
  const startOfNextDay = new Date(startOfDay);
  startOfNextDay.setUTCDate(startOfDay.getUTCDate() + 1);
  const [usage] = await Transaction.aggregate([
    { $match: {
      fromAccount: sender._id,
      type: 'transfer',
      status: 'completed',
      createdAt: { $gte: startOfDay, $lt: startOfNextDay },
    } },
    { $group: { _id: null, spent: { $sum: '$amount' } } },
  ]).session(session);
  const spent = usage?.spent ?? 0;
  if (!Number.isSafeInteger(spent) || spent < 0 || amount > dailyLimit - spent) {
    throw new AppError('Transfer would exceed the daily transfer limit', 409);
  }

  // Competing transfers both write this sender. A write conflict retries the
  // whole transaction, including this day's usage query, against a new snapshot.
  const updated = await Account.findOneAndUpdate(
    { _id: sender._id, userId, status: 'active', balance: { $gte: amount } },
    { $inc: { balance: -amount } },
    { returnDocument: 'after', session }
  ).lean();

  if (!updated) throw new AppError('Sender balance or account status changed', 409);
  return updated;
};

const creditRecipient = async (recipient, amount, session) => {
  const maximumBeforeCredit = Number.MAX_SAFE_INTEGER - amount;
  if (!Number.isSafeInteger(recipient.balance) || recipient.balance > maximumBeforeCredit) {
    throw new AppError('Transfer would exceed the receiver balance limit', 409);
  }

  const updated = await Account.findOneAndUpdate(
    { _id: recipient._id, status: 'active', balance: { $lte: maximumBeforeCredit } },
    { $inc: { balance: amount } },
    { returnDocument: 'after', session }
  ).lean();

  if (!updated) throw new AppError('Receiver balance or account status changed', 409);
  return updated;
};

const getLegacyNames = async (sender, recipient, session) => {
  const holders = await User.find({ _id: { $in: [sender.userId, recipient.userId] } })
    .select('name').session(session).lean();
  const senderHolder = holders.find((holder) => holder._id.equals(sender.userId));
  const recipientHolder = holders.find((holder) => holder._id.equals(recipient.userId));
  if (!senderHolder || !recipientHolder) throw new AppError('Account holder not found', 404);
  return { senderName: senderHolder.name, receiverName: recipientHolder.name };
};

const postTransfer = async (userId, request) => {
  const { sourceId, beneficiaryId, toAccountNumber, amount, note, key, requestFingerprint } = request;
  if (toAccountNumber) {
    const existing = await findReplay(userId, key, requestFingerprint);
    if (existing) return existing;
    await consumeLookup(userId);
  }

  try {
    return await withPostingTransaction(async (session) => {
      const existing = await findReplay(userId, key, requestFingerprint, session);
      if (existing) return existing;

      const { maxAmount, dailyLimit } = getTransferLimits();
      if (amount > maxAmount) throw new AppError('Transfer exceeds the per-transfer limit', 409);

      const sourceFilter = sourceId ? { _id: sourceId, userId } : { userId };
      const sender = await Account.findOne(sourceFilter).session(session).lean();
      if (!sender) throw new AppError('Bank account not found', 404);
      if (sender.status !== 'active') throw new AppError('Only active accounts can send transfers', 403);
      const recipient = await resolveRecipient(userId, sender, request, session);

      const names = toAccountNumber ? await getLegacyNames(sender, recipient, session) : {};
      const postedAt = new Date();
      const updatedSender = await debitSender(sender, userId, amount, dailyLimit, postedAt, session);
      const updatedRecipient = await creditRecipient(recipient, amount, session);

      const transaction = await recordPosting({
        fromAccount: sender._id,
        toAccount: recipient._id,
        type: 'transfer',
        amount,
        createdAt: postedAt,
        ...names,
      }, accountLedger(updatedSender, sender.balance), accountLedger(updatedRecipient, recipient.balance), session);

      const record = await new Transfer({
        transactionId: transaction._id,
        actorId: userId,
        sourceId: sender._id,
        destinationId: recipient._id,
        sourceAccountNumber: sender.accountNumber,
        destinationAccountLast4: recipient.accountNumber.slice(-4),
        amount,
        sourceBalanceAfter: updatedSender.balance,
        note,
        idempotencyKey: key,
        requestFingerprint,
        createdAt: transaction.createdAt,
      }).save({ session });

      return { record, transaction, replayed: false };
    });
  } catch (error) {
    // A competing transaction may win the unique-key insert, including for a
    // different source account. The losing transaction has already rolled back.
    if (key && error.code === 11000 && error.keyPattern?.idempotencyKey) {
      const existing = await findReplay(userId, key, requestFingerprint);
      if (existing) return existing;
    }
    throw error;
  }
};

const formatReceipt = (record, direction) => ({
  id: record.transactionId,
  amount: record.amount,
  currency: 'INR',
  status: 'completed',
  direction,
  sourceAccountLast4: record.sourceAccountNumber.slice(-4),
  destinationAccountLast4: record.destinationAccountLast4,
  note: record.note ?? null,
  createdAt: record.createdAt,
});

const createTransfer = async (userId, body, key) => {
  validateIdempotencyKey(key);
  const { sourceId, beneficiaryId, amount, note } = body;
  if (typeof sourceId !== 'string' || !mongoose.isObjectIdOrHexString(sourceId)) {
    throw new AppError('Invalid source account ID', 400);
  }
  if (typeof beneficiaryId !== 'string' || !mongoose.isObjectIdOrHexString(beneficiaryId)) {
    throw new AppError('Invalid beneficiary ID', 400);
  }
  validateAmount(amount);
  if (note !== undefined && (typeof note !== 'string' || note.trim().length > 140)) {
    throw new AppError('Note must be a string of up to 140 characters', 400);
  }

  const source = sourceId.toLowerCase();
  const beneficiary = beneficiaryId.toLowerCase();
  const normalizedNote = note?.trim() || null;
  const { record, replayed } = await postTransfer(userId, {
    sourceId: source,
    beneficiaryId: beneficiary,
    amount,
    note: normalizedNote,
    key,
    requestFingerprint: fingerprint(['beneficiary', source, beneficiary, amount, normalizedNote]),
  });
  return {
    replayed,
    transfer: formatReceipt(record, 'debit'),
    account: { id: record.sourceId, balance: record.sourceBalanceAfter },
  };
};

const getTransfer = async (userId, id) => {
  if (!mongoose.isObjectIdOrHexString(id)) throw new AppError('Invalid transfer ID', 400);
  const account = await Account.findOne({ userId }).select('_id').lean();
  if (!account) throw new AppError('Transfer not found', 404);
  const record = await Transfer.findOne({
    transactionId: id,
    $or: [{ sourceId: account._id }, { destinationId: account._id }],
  }).lean();
  if (!record) throw new AppError('Transfer not found', 404);
  return formatReceipt(record, account._id.equals(record.sourceId) ? 'debit' : 'credit');
};

const transferToAccountNumber = async (userId, toAccountNumber, amount, key) => {
  validateAmount(amount);
  if (typeof toAccountNumber !== 'string' || !/^\d{12}$/.test(toAccountNumber)) {
    throw new AppError('Receiver account number must be a 12-digit string', 400);
  }
  if (key !== undefined) validateIdempotencyKey(key);
  const { record, transaction } = await postTransfer(userId, {
    toAccountNumber,
    amount,
    key,
    requestFingerprint: key ? fingerprint(['accountNumber', toAccountNumber, amount]) : undefined,
  });
  return {
    transaction: transaction || await Transaction.findById(record.transactionId).lean(),
    account: { accountNumber: record.sourceAccountNumber, balance: record.sourceBalanceAfter },
  };
};

module.exports = { createTransfer, getTransfer, transferToAccountNumber };
