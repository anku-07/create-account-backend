const express = require('express');
const { deposit, transfer, getHistory } = require('../controllers/transactionController');
const { protect } = require('../middleware/authMiddleware');

const router = express.Router();

router.use(protect);
router.get('/', getHistory);
router.post('/deposit', deposit);
router.post('/transfer', transfer);

module.exports = router;
