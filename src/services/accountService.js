const crypto = require('crypto');
const QRCode = require('qrcode');
const Account = require('../models/Account');
const User = require('../models/User');
const AppError = require('../utils/AppError');

const VALID_STATUSES = ['active', 'blocked'];
const UPI_HANDLE = 'bankflow';

const formatAccount = (account) => ({
  id: account._id,
  userId: account.userId,
  accountNumber: account.accountNumber,
  upiId: account.upiId,
  balance: account.balance,
  balanceInRupees: Number((account.balance / 100).toFixed(2)),
  status: account.status,
  createdAt: account.createdAt,
  updatedAt: account.updatedAt,
});

/**
 * Generates a unique 12-digit bank account number prefixed with "1000".
 */
const generateUniqueAccountNumber = async () => {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const suffix = crypto.randomInt(10000000, 100000000).toString();
    const candidate = `1000${suffix}`;
    const exists = await Account.exists({ accountNumber: candidate });
    if (!exists) {
      return candidate;
    }
  }

  throw new AppError('Unable to generate unique account number, please try again', 500);
};

/**
 * Generates a unique UPI ID from the user's name and account number.
 */
const generateUniqueUpiId = async (userName, accountNumber) => {
  const cleanName = (userName || 'user')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .slice(0, 12) || 'user';
  const lastFour = accountNumber.slice(-4);
  const baseCandidate = `${cleanName}${lastFour}@${UPI_HANDLE}`;

  if (!(await Account.exists({ upiId: baseCandidate }))) {
    return baseCandidate;
  }

  for (let attempt = 0; attempt < 10; attempt += 1) {
    const randomSuffix = crypto.randomInt(100, 1000);
    const candidate = `${cleanName}${lastFour}${randomSuffix}@${UPI_HANDLE}`;
    if (!(await Account.exists({ upiId: candidate }))) {
      return candidate;
    }
  }

  throw new AppError('Unable to generate unique UPI ID, please try again', 500);
};

/**
 * Builds a standard UPI payment URI and renders it as a base64 PNG QR code data URL.
 */
const generateUpiQrPayload = async ({ upiId, name, amountInRupees }) => {
  const params = new URLSearchParams({
    pa: upiId,
    pn: name || 'BankFlow User',
    cu: 'INR',
  });

  if (amountInRupees !== undefined) {
    params.set('am', Number(amountInRupees).toFixed(2));
  }

  const upiUri = `upi://pay?${params.toString()}`;
  const qrCode = await QRCode.toDataURL(upiUri, {
    width: 300,
    margin: 2,
  });

  return { upiUri, qrCode };
};

/**
 * Create a new bank account (with unique accountNumber, upiId, and QR code) for the authenticated user.
 */
const createAccount = async (userId) => {
  const existingAccount = await Account.findOne({ userId });

  if (existingAccount) {
    throw new AppError('Bank account already exists for this user', 409);
  }

  const user = await User.findById(userId);
  if (!user) {
    throw new AppError('User not found', 404);
  }

  const accountNumber = await generateUniqueAccountNumber();
  const upiId = await generateUniqueUpiId(user.name, accountNumber);

  const account = await Account.create({
    userId,
    accountNumber,
    upiId,
    balance: 0,
    status: 'active',
  });

  const { upiUri, qrCode } = await generateUpiQrPayload({
    upiId,
    name: user.name,
  });

  return {
    ...formatAccount(account),
    upiUri,
    qrCode,
  };
};

/**
 * Get the authenticated user's bank account details (including upiUri and qrCode).
 */
const getMyAccount = async (userId) => {
  const [account, user] = await Promise.all([
    Account.findOne({ userId }),
    User.findById(userId),
  ]);

  if (!account) {
    throw new AppError('Bank account not found', 404);
  }

  const { upiUri, qrCode } = await generateUpiQrPayload({
    upiId: account.upiId,
    name: user?.name,
  });

  return {
    ...formatAccount(account),
    upiUri,
    qrCode,
  };
};

/**
 * Get the authenticated user's UPI QR code (supports optional fixed amount in INR).
 */
const getAccountQr = async (userId, amountQuery) => {
  let amountInRupees;

  if (amountQuery !== undefined && amountQuery !== '') {
    const parsed = Number(amountQuery);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      throw new AppError('Amount must be a positive number', 400);
    }
    amountInRupees = parsed;
  }

  const [account, user] = await Promise.all([
    Account.findOne({ userId }),
    User.findById(userId),
  ]);

  if (!account) {
    throw new AppError('Bank account not found', 404);
  }

  const { upiUri, qrCode } = await generateUpiQrPayload({
    upiId: account.upiId,
    name: user?.name,
    amountInRupees,
  });

  return {
    accountNumber: account.accountNumber,
    upiId: account.upiId,
    upiUri,
    qrCode,
  };
};

/**
 * Get the authenticated user's available balance.
 */
const getAccountBalance = async (userId) => {
  const account = await Account.findOne({ userId });

  if (!account) {
    throw new AppError('Bank account not found', 404);
  }

  return {
    accountNumber: account.accountNumber,
    upiId: account.upiId,
    balance: account.balance,
    balanceInRupees: Number((account.balance / 100).toFixed(2)),
    status: account.status,
  };
};

/**
 * Update account status ("active" or "blocked").
 */
const updateAccountStatus = async (userId, status) => {
  if (!VALID_STATUSES.includes(status)) {
    throw new AppError('Status must be either active or blocked', 400);
  }

  const account = await Account.findOneAndUpdate(
    { userId },
    { status },
    { new: true, runValidators: true }
  );

  if (!account) {
    throw new AppError('Bank account not found', 404);
  }

  return formatAccount(account);
};

module.exports = {
  createAccount,
  getMyAccount,
  getAccountQr,
  getAccountBalance,
  updateAccountStatus,
};
