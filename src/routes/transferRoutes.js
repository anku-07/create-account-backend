const express = require('express');
const { protect } = require('../middleware/authMiddleware');
const transferService = require('../services/transferService');

const router = express.Router();
router.use(protect);

router.post('/', async (req, res) => {
  const { replayed, transfer, account } = await transferService.createTransfer(
    req.user._id, req.body ?? {}, req.get('Idempotency-Key')
  );
  res.status(replayed ? 200 : 201).json({ success: true, data: { transfer, account } });
});

router.get('/:id', async (req, res) => {
  const transfer = await transferService.getTransfer(req.user._id, req.params.id);
  res.json({ success: true, data: { transfer } });
});

module.exports = router;
