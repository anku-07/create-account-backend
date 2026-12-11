const { Schema, model } = require('mongoose');

const ledgerEntrySchema = new Schema({
  transactionId: { type: Schema.Types.ObjectId, ref: 'Transaction', required: true, immutable: true },
  ledgerAccountId: { type: String, required: true, immutable: true },
  signedAmountMinor: {
    type: Number,
    required: true,
    immutable: true,
    validate: Number.isSafeInteger,
  },
  balanceBefore: { type: Number, default: null, immutable: true },
  balanceAfter: { type: Number, default: null, immutable: true },
  currency: { type: String, enum: ['INR'], default: 'INR', immutable: true },
  createdAt: { type: Date, required: true, immutable: true },
}, { versionKey: false });

ledgerEntrySchema.index({ transactionId: 1, ledgerAccountId: 1 }, { unique: true });

module.exports = model('LedgerEntry', ledgerEntrySchema);
