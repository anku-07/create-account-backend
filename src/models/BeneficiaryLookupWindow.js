const { Schema, model } = require('mongoose');

const beneficiaryLookupWindowSchema = new Schema({
  _id: String,
  attempts: { type: Number, required: true },
  expiresAt: { type: Date, required: true, expires: 0 },
}, { versionKey: false });

module.exports = model('BeneficiaryLookupWindow', beneficiaryLookupWindowSchema);
