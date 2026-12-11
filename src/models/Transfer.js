const { Schema, model } = require('mongoose');

const transferSchema = new Schema({
  transactionId: { type: Schema.Types.ObjectId, ref: 'Transaction', required: true, unique: true },
  actorId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  sourceId: { type: Schema.Types.ObjectId, ref: 'Account', required: true },
  destinationId: { type: Schema.Types.ObjectId, ref: 'Account', required: true },
  sourceAccountNumber: { type: String, required: true },
  destinationAccountLast4: { type: String, required: true },
  amount: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
  sourceBalanceAfter: { type: Number, required: true, min: 0, validate: Number.isSafeInteger },
  note: { type: String, default: null, maxlength: 140 },
  idempotencyKey: String,
  requestFingerprint: String,
  createdAt: { type: Date, required: true },
}, { versionKey: false });

transferSchema.index({ actorId: 1, idempotencyKey: 1 }, {
  unique: true,
  partialFilterExpression: { idempotencyKey: { $type: 'string' } },
});

module.exports = model('Transfer', transferSchema);
