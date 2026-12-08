const User = require('../models/User');
const {
  generateAccessToken,
  generateRefreshToken,
  verifyRefreshToken,
  hashToken,
} = require('../utils/generateToken');
const AppError = require('../utils/AppError');

const formatUser = (user) => ({
  id: user._id,
  name: user.name,
  email: user.email,
  createdAt: user.createdAt,
  updatedAt: user.updatedAt,
});

/**
 * Generates an access + refresh token pair and persists the hashed refresh token.
 */
const issueTokensForUser = async (user) => {
  const userId = user._id.toString();
  const accessToken = generateAccessToken(userId);
  const refreshToken = generateRefreshToken(userId);

  user.refreshTokenHash = hashToken(refreshToken);
  await user.save({ validateBeforeSave: false });

  return { accessToken, refreshToken };
};

/**
 * Register a new user account and return user details with access and refresh tokens.
 */
const registerUser = async ({ name, email, password }) => {
  const normalizedEmail = email.trim().toLowerCase();
  const existingUser = await User.findOne({ email: normalizedEmail });

  if (existingUser) {
    throw new AppError('An account with this email already exists', 409);
  }

  const user = await User.create({
    name,
    email: normalizedEmail,
    password,
  });

  const { accessToken, refreshToken } = await issueTokensForUser(user);

  return {
    user: formatUser(user),
    accessToken,
    refreshToken,
  };
};

/**
 * Authenticate an existing user and return user details with access and refresh tokens.
 */
const loginUser = async ({ email, password }) => {
  const normalizedEmail = email.trim().toLowerCase();
  const user = await User.findOne({ email: normalizedEmail }).select('+password');

  if (!user || !(await user.comparePassword(password))) {
    throw new AppError('Invalid email or password', 401);
  }

  const { accessToken, refreshToken } = await issueTokensForUser(user);

  return {
    user: formatUser(user),
    accessToken,
    refreshToken,
  };
};

/**
 * Validate a refresh token, rotate it, and return a new access + refresh token pair.
 */
const refreshAccessToken = async (refreshToken) => {
  let decoded;
  try {
    decoded = verifyRefreshToken(refreshToken);
  } catch (error) {
    if (error.name === 'JsonWebTokenError' || error.name === 'TokenExpiredError') {
      throw new AppError('Invalid or expired refresh token', 401);
    }
    throw error;
  }

  const user = await User.findById(decoded.id).select('+refreshTokenHash');

  if (!user || !user.refreshTokenHash) {
    throw new AppError('Invalid or revoked refresh token', 401);
  }

  const incomingHash = hashToken(refreshToken);
  if (user.refreshTokenHash !== incomingHash) {
    // Possible token reuse: revoke the stored session token
    user.refreshTokenHash = null;
    await user.save({ validateBeforeSave: false });
    throw new AppError('Refresh token reuse detected, please log in again', 401);
  }

  return issueTokensForUser(user);
};

/**
 * Revoke the user's stored refresh token.
 */
const logoutUser = async (userId) => {
  await User.findByIdAndUpdate(userId, { refreshTokenHash: null });
};

/**
 * Fetch the profile of the authenticated user by ID.
 */
const getUserProfile = async (userId) => {
  const user = await User.findById(userId);

  if (!user) {
    throw new AppError('User not found', 404);
  }

  return formatUser(user);
};

module.exports = {
  registerUser,
  loginUser,
  refreshAccessToken,
  logoutUser,
  getUserProfile,
};
