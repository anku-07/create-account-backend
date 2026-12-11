const authService = require('../services/authService');
const AppError = require('../utils/AppError');
const { setAuthCookies, clearAuthCookies } = require('../utils/authCookies');

/**
 * POST /api/auth/register
 */
const register = async (req, res, next) => {
  try {
    const { name, email, password } = req.body ?? {};

    if ([name, email, password].some((value) => typeof value !== 'string' || !value)) {
      return next(new AppError('Name, email, and password are required', 400));
    }

    const result = await authService.registerUser({ name, email, password });
    setAuthCookies(res, result);

    return res.status(201).json({
      success: true,
      message: 'User registered successfully',
      data: result,
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * POST /api/auth/login
 */
const login = async (req, res, next) => {
  try {
    const { email, password } = req.body ?? {};

    if ([email, password].some((value) => typeof value !== 'string' || !value)) {
      return next(new AppError('Email and password are required', 400));
    }

    const result = await authService.loginUser({ email, password });
    setAuthCookies(res, result);

    return res.status(200).json({
      success: true,
      message: 'Login successful',
      data: result,
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * POST /api/auth/refresh
 */
const refreshToken = async (req, res, next) => {
  try {
    const token = req.cookies?.refreshToken || req.body?.refreshToken;

    if (!token) {
      return next(new AppError('Refresh token is required', 400));
    }

    const tokens = await authService.refreshAccessToken(token);
    setAuthCookies(res, tokens);

    return res.status(200).json({
      success: true,
      message: 'Token refreshed successfully',
      data: tokens,
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * POST /api/auth/logout
 */
const logout = async (req, res, next) => {
  try {
    await authService.logoutUser(req.user._id);
    clearAuthCookies(res);

    return res.status(200).json({
      success: true,
      message: 'Logged out successfully',
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * GET /api/auth/profile
 */
const getProfile = async (req, res, next) => {
  try {
    const user = await authService.getUserProfile(req.user._id);

    return res.status(200).json({
      success: true,
      data: { user },
    });
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  register,
  login,
  refreshToken,
  logout,
  getProfile,
};
