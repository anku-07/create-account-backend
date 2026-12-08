const express = require('express');
const {
  createAccount,
  getMyAccount,
  getMyQr,
  getBalance,
  updateStatus,
} = require('../controllers/accountController');
const { protect } = require('../middleware/authMiddleware');

const router = express.Router();

router.use(protect);

router.post('/', createAccount);
router.get('/me', getMyAccount);
router.get('/me/qr', getMyQr);
router.get('/me/balance', getBalance);
router.patch('/me/status', updateStatus);

module.exports = router;
