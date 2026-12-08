const crypto = require('crypto');
const jwt = require('jsonwebtoken');

/**
 * Generates a short-lived JWT access token for the given user ID.
 * @param {string} userId
 * @returns {string}
 */
const generateAccessToken = (userId) => {
  const secret = process.env.JWT_SECRET;

  if (!secret) {
    throw new Error('JWT_SECRET is not defined in environment variables');
  }

  return jwt.sign({ id: userId, type: 'access' }, secret, {
    expiresIn: process.env.JWT_ACCESS_EXPIRES_IN || '15m',
  });
};

/**
 * Generates a long-lived JWT refresh token for the given user ID.
 * @param {string} userId
 * @returns {string}
 */
const generateRefreshToken = (userId) => {
  const secret = process.env.JWT_REFRESH_SECRET;

  if (!secret) {
    throw new Error('JWT_REFRESH_SECRET is not defined in environment variables');
  }

  return jwt.sign({ id: userId, type: 'refresh' }, secret, {
    expiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d',
  });
};

/**
 * Verifies a refresh token and returns its decoded payload.
 * @param {string} token
 * @returns {object}
 */
const verifyRefreshToken = (token) => {
  const secret = process.env.JWT_REFRESH_SECRET;

  if (!secret) {
    throw new Error('JWT_REFRESH_SECRET is not defined in environment variables');
  }

  const decoded = jwt.verify(token, secret);

  if (decoded.type !== 'refresh') {
    const err = new Error('Invalid token type');
    err.name = 'JsonWebTokenError';
    throw err;
  }

  return decoded;
};

/**
 * Hashes a token with SHA-256 for safe database storage.
 * @param {string} token
 * @returns {string}
 */
const hashToken = (token) => {
  return crypto.createHash('sha256').update(token).digest('hex');
};

module.exports = {
  generateAccessToken,
  generateRefreshToken,
  verifyRefreshToken,
  hashToken,
};
