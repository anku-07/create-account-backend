const accountService = require('../services/accountService');
const AppError = require('../utils/AppError');

/**
 * POST /api/accounts
 */
const createAccount = async (req, res, next) => {
  try {
    const account = await accountService.createAccount(req.user._id);

    return res.status(201).json({
      success: true,
      message: 'Bank account created successfully',
      data: { account },
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * GET /api/accounts/me
 */
const getMyAccount = async (req, res, next) => {
  try {
    const account = await accountService.getMyAccount(req.user._id);

    return res.status(200).json({
      success: true,
      data: { account },
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * GET /api/accounts/me/qr
 */
const getMyQr = async (req, res, next) => {
  try {
    const qrData = await accountService.getAccountQr(req.user._id, req.query.amount);

    return res.status(200).json({
      success: true,
      data: qrData,
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * GET /api/accounts/me/balance
 */
const getBalance = async (req, res, next) => {
  try {
    const balanceInfo = await accountService.getAccountBalance(req.user._id);

    return res.status(200).json({
      success: true,
      data: balanceInfo,
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * PATCH /api/accounts/me/status
 */
const updateStatus = async (req, res, next) => {
  try {
    const status = req.body?.status;

    if (!status) {
      return next(new AppError('Status is required', 400));
    }

    const account = await accountService.updateAccountStatus(req.user._id, status);

    return res.status(200).json({
      success: true,
      message: `Account status updated to ${account.status}`,
      data: { account },
    });
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  createAccount,
  getMyAccount,
  getMyQr,
  getBalance,
  updateStatus,
};
