const mongoose = require('mongoose');

const transactionSchema = new mongoose.Schema(
  {
    fromAccount: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Account',
      default: null,
      required: [
        function () { return this.type === 'transfer'; },
        'Sender account is required for a transfer',
      ],
    },
    toAccount: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Account',
      required: [true, 'Destination account is required'],
    },
    senderName: { type: String, default: null },
    receiverName: { type: String, default: null },
    senderReadAt: { type: Date, default: null },
    recipientReadAt: { type: Date, default: null },
    amount: {
      type: Number,
      required: [true, 'Amount is required'],
      min: [1, 'Amount must be at least one paise'],
      validate: {
        validator: Number.isSafeInteger,
        message: 'Amount must be a safe integer in paise',
      },
    },
    type: {
      type: String,
      enum: ['deposit', 'transfer'],
      required: true,
    },
    status: {
      type: String,
      enum: ['completed'],
      required: true,
    },
  },
  { timestamps: true }
);

transactionSchema.index({ fromAccount: 1, createdAt: -1, _id: -1 });
transactionSchema.index({ toAccount: 1, createdAt: -1, _id: -1 });

module.exports = mongoose.model('Transaction', transactionSchema);
