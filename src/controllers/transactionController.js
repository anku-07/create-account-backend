const transactionService = require('../services/transactionService');

/**
 * POST /api/transactions/deposit
 */
const deposit = async (req, res, next) => {
  try {
    const data = await transactionService.depositMoney(req.user._id, req.body?.amount);

    return res.status(201).json({
      success: true,
      message: 'Deposit completed successfully',
      data,
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * POST /api/transactions/transfer
 */
const transfer = async (req, res, next) => {
  try {
    const { toAccountNumber, amount } = req.body || {};
    const data = await transactionService.transferMoney(
      req.user._id, toAccountNumber, amount, req.get('Idempotency-Key')
    );

    return res.status(201).json({
      success: true,
      message: 'Transfer completed successfully',
      data,
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * GET /api/transactions
 */
const getHistory = async (req, res, next) => {
  try {
    const data = await transactionService.getTransactionHistory(req.user._id, req.query);

    return res.status(200).json({ success: true, data });
  } catch (error) {
    return next(error);
  }
};

module.exports = { deposit, transfer, getHistory };
