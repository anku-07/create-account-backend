const mongoose = require('mongoose');

const accountSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'User ID is required'],
      unique: true,
    },
    accountNumber: {
      type: String,
      required: [true, 'Account number is required'],
      unique: true,
      trim: true,
    },
    upiId: {
      type: String,
      required: [true, 'UPI ID is required'],
      unique: true,
      lowercase: true,
      trim: true,
    },
    // Stored in integer paise (100 paise = 1 INR) to avoid floating-point errors
    balance: {
      type: Number,
      default: 0,
      min: [0, 'Balance cannot be negative'],
      validate: {
        validator: Number.isInteger,
        message: 'Balance must be an integer value in paise',
      },
    },
    status: {
      type: String,
      enum: {
        values: ['active', 'blocked'],
        message: 'Status must be either active or blocked',
      },
      default: 'active',
    },
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model('Account', accountSchema);
