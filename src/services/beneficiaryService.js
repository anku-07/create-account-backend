const mongoose = require('mongoose');
const Account = require('../models/Account');
const Beneficiary = require('../models/Beneficiary');
const BeneficiaryLookupWindow = require('../models/BeneficiaryLookupWindow');
const AppError = require('../utils/AppError');

const LOOKUP_WINDOW_MS = 60_000;
const ATTEMPTS_PER_WINDOW = 10;

const consumeLookup = async (ownerId) => {
  const now = Date.now();
  const window = Math.floor(now / LOOKUP_WINDOW_MS);
  const expiresAt = new Date((window + 1) * LOOKUP_WINDOW_MS);
  const filter = { _id: `${ownerId}:${window}` };
  const update = { $inc: { attempts: 1 }, $setOnInsert: { expiresAt } };
  let result;

  try {
    result = await BeneficiaryLookupWindow.findOneAndUpdate(filter, update, {
      upsert: true, returnDocument: 'after',
    });
  } catch (error) {
    if (error.code !== 11000) throw error;
    result = await BeneficiaryLookupWindow.findOneAndUpdate(filter, update, { returnDocument: 'after' });
  }

  if (result.attempts > ATTEMPTS_PER_WINDOW) {
    const error = new AppError('Too many recipient lookups. Try again later.', 429);
    error.retryAfter = Math.max(1, Math.ceil((expiresAt.getTime() - Date.now()) / 1000));
    throw error;
  }
};

const formatBeneficiary = (beneficiary, recipient) => {
  const name = recipient?.userId?.name?.trim();
  const maskedName = name ? name.split(/\s+/).slice(0, 2)
    .map((part) => `${Array.from(part)[0]}***`).join(' ') : null;
  return {
    id: beneficiary._id,
    nickname: beneficiary.nickname ?? null,
    recipient: recipient ? {
      accountLast4: recipient.accountNumber.slice(-4),
      maskedName,
      status: recipient.status,
    } : null,
    createdAt: beneficiary.createdAt,
  };
};

const addBeneficiary = async (ownerId, accountNumber, nickname) => {
  if (typeof accountNumber !== 'string' || !/^\d{12}$/.test(accountNumber)) {
    throw new AppError('Recipient account number must be a 12-digit string', 400);
  }
  if (nickname !== undefined && (typeof nickname !== 'string' || nickname.trim().length > 60)) {
    throw new AppError('Nickname must be a string of up to 60 characters', 400);
  }

  await consumeLookup(ownerId);
  const recipient = await Account.findOne({ accountNumber }).select('accountNumber userId status').lean();
  if (!recipient) throw new AppError('Recipient account not found', 404);
  if (recipient.userId.equals(ownerId)) throw new AppError('Cannot add your own account as a beneficiary', 400);

  await Account.populate(recipient, { path: 'userId', select: 'name' });
  let beneficiary;
  try {
    beneficiary = await Beneficiary.create({
      ownerId,
      recipientAccountId: recipient._id,
      nickname: nickname?.trim() || null,
    });
  } catch (error) {
    if (error.code !== 11000) throw error;
    throw new AppError('Beneficiary already exists', 409);
  }

  return formatBeneficiary(beneficiary, recipient);
};

const listBeneficiaries = async (ownerId) => {
  const beneficiaries = await Beneficiary.find({ ownerId }).sort({ createdAt: -1, _id: -1 })
    .populate({
      path: 'recipientAccountId',
      select: 'accountNumber userId status',
      populate: { path: 'userId', select: 'name' },
    }).lean();

  return beneficiaries.map((beneficiary) => formatBeneficiary(beneficiary, beneficiary.recipientAccountId));
};

const removeBeneficiary = async (ownerId, id) => {
  if (!mongoose.isObjectIdOrHexString(id)) throw new AppError('Invalid beneficiary ID', 400);
  const result = await Beneficiary.deleteOne({ _id: id, ownerId });
  if (result.deletedCount === 0) throw new AppError('Beneficiary not found', 404);
};

module.exports = { addBeneficiary, listBeneficiaries, removeBeneficiary, consumeLookup };
