const { Schema, model } = require('mongoose');

const beneficiarySchema = new Schema({
  ownerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  recipientAccountId: { type: Schema.Types.ObjectId, ref: 'Account', required: true },
  nickname: { type: String, default: null, maxlength: 60 },
}, { timestamps: true });

beneficiarySchema.index({ ownerId: 1, recipientAccountId: 1 }, { unique: true });

module.exports = model('Beneficiary', beneficiarySchema);
