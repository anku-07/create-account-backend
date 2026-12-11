const express = require('express');
const { protect } = require('../middleware/authMiddleware');
const beneficiaryService = require('../services/beneficiaryService');

const router = express.Router();
router.use(protect);

router.post('/', async (req, res) => {
  const { accountNumber, nickname } = req.body ?? {};
  const beneficiary = await beneficiaryService.addBeneficiary(req.user._id, accountNumber, nickname);
  res.status(201).json({ success: true, data: { beneficiary } });
});

router.get('/', async (req, res) => {
  const beneficiaries = await beneficiaryService.listBeneficiaries(req.user._id);
  res.json({ success: true, data: { beneficiaries } });
});

router.delete('/:id', async (req, res) => {
  await beneficiaryService.removeBeneficiary(req.user._id, req.params.id);
  res.sendStatus(204);
});

module.exports = router;
