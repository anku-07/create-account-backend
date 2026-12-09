const mongoose = require('mongoose');
const Account = require('../models/Account');
const Transaction = require('../models/Transaction');
const AppError = require('../utils/AppError');

const getReadField = (transaction, accountId) =>
  accountId.equals(transaction.fromAccount) ? 'senderReadAt' : 'recipientReadAt';

const formatNotification = (transaction, accountId) => {
  const readField = getReadField(transaction, accountId);
  const isDebit = readField === 'senderReadAt';
  const transferTitle = isDebit ? 'Money sent' : 'Money received';

  return {
    id: transaction._id,
    type: transaction.type,
    direction: isDebit ? 'debit' : 'credit',
    title: transaction.type === 'deposit' ? 'Deposit credited' : transferTitle,
    amount: transaction.amount,
    senderName: transaction.senderName ?? null,
    receiverName: transaction.receiverName ?? null,
    createdAt: transaction.createdAt,
    readAt: transaction[readField] ?? null,
  };
};

const findAccount = (userId) => Account.findOne({ userId }).select('_id').lean();

const openNotificationStream = async (userId) => {
  const account = await findAccount(userId);
  if (!account) throw new AppError('Bank account not found', 404);

  // Watch committed transactions involving this account across all API instances.
  const stream = Transaction.collection.watch([
    {
      $match: {
        operationType: 'insert',
        $or: [
          { 'fullDocument.fromAccount': account._id },
          { 'fullDocument.toAccount': account._id },
        ],
        'fullDocument.status': 'completed',
      },
    },
  ], { maxAwaitTimeMS: 1000 });

  return { stream, accountId: account._id };
};

const accountTransactions = (accountId) => ({
  $or: [{ fromAccount: accountId }, { toAccount: accountId }],
  status: 'completed',
});

const getNotifications = async (userId) => {
  const account = await findAccount(userId);
  if (!account) return [];

  const transactions = await Transaction.find(accountTransactions(account._id))
    .sort({ createdAt: -1, _id: -1 })
    .limit(50)
    .lean();

  return transactions.map((transaction) => formatNotification(transaction, account._id));
};

const markNotificationRead = async (userId, notificationId) => {
  if (!mongoose.isObjectIdOrHexString(notificationId)) {
    throw new AppError('Invalid notification ID', 400);
  }

  const account = await findAccount(userId);
  if (!account) throw new AppError('Notification not found', 404);

  const filter = { _id: notificationId, ...accountTransactions(account._id) };
  const transaction = await Transaction.findOne(filter).lean();
  if (!transaction) throw new AppError('Notification not found', 404);

  const readField = getReadField(transaction, account._id);
  if (transaction[readField]) return formatNotification(transaction, account._id);

  const updated = await Transaction.findOneAndUpdate(
    { ...filter, [readField]: null },
    { $set: { [readField]: new Date() } },
    { returnDocument: 'after', timestamps: false }
  ).lean();

  // Repeating the request keeps the original read time.
  const notification = updated || await Transaction.findOne(filter).lean();
  if (!notification) throw new AppError('Notification not found', 404);

  return formatNotification(notification, account._id);
};

module.exports = { getNotifications, markNotificationRead, openNotificationStream, formatNotification };
