const jwt = require('jsonwebtoken');
const User = require('../models/User');
const AppError = require('../utils/AppError');

/**
 * Middleware that verifies the JWT from the Authorization header or accessToken cookie
 * and attaches the authenticated user to req.user.
 */
const protect = async (req, res, next) => {
  try {
    let token = null;
    const authHeader = req.headers.authorization;

    if (authHeader && authHeader.startsWith('Bearer ')) {
      token = authHeader.split(' ')[1];
    } else if (req.cookies && req.cookies.accessToken) {
      token = req.cookies.accessToken;
    }

    if (!token) {
      return next(new AppError('Not authorized, no token provided', 401));
    }

    const secret = process.env.JWT_SECRET;

    if (!secret) {
      return next(new Error('JWT_SECRET is not defined in environment variables'));
    }

    const decoded = jwt.verify(token, secret);

    if (decoded.type && decoded.type !== 'access') {
      return next(new AppError('Not authorized, invalid token type', 401));
    }

    const user = await User.findById(decoded.id);

    if (!user) {
      return next(new AppError('Not authorized, user no longer exists', 401));
    }

    req.user = user;
    req.authExpiresAt = decoded.exp === undefined ? null : decoded.exp * 1000;
    return next();
  } catch (error) {
    if (error.name === 'JsonWebTokenError' || error.name === 'TokenExpiredError') {
      return next(new AppError('Not authorized, invalid or expired token', 401));
    }
    return next(error);
  }
};

module.exports = { protect };
