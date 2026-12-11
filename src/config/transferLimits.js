const readLimit = (name, fallback) => {
  const configured = process.env[name];
  if (configured === undefined) return fallback;
  const amount = /^\d+$/.test(configured) ? Number(configured) : NaN;
  if (!Number.isSafeInteger(amount) || amount < 1) {
    throw new Error(`${name} must be a positive safe integer in paise`);
  }
  return amount;
};

const getTransferLimits = () => {
  const maxAmount = readLimit('TRANSFER_MAX_AMOUNT_PAISE', 1_000_000);
  const dailyLimit = readLimit('TRANSFER_DAILY_LIMIT_PAISE', 2_500_000);
  if (maxAmount > dailyLimit) {
    throw new Error('TRANSFER_MAX_AMOUNT_PAISE cannot exceed TRANSFER_DAILY_LIMIT_PAISE');
  }
  return { maxAmount, dailyLimit };
};

module.exports = getTransferLimits;
