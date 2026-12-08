const ACCESS_COOKIE_MAX_AGE_MS = 15 * 60 * 1000; // 15 minutes
const REFRESH_COOKIE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

const getBaseCookieOptions = () => {
  const isProduction = process.env.NODE_ENV === 'production';

  return {
    httpOnly: true,
    secure: isProduction,
    sameSite: isProduction ? 'none' : 'lax',
    path: '/',
  };
};

/**
 * Sets HttpOnly accessToken and refreshToken cookies on the response.
 */
const setAuthCookies = (res, { accessToken, refreshToken }) => {
  const baseOptions = getBaseCookieOptions();

  res.cookie('accessToken', accessToken, {
    ...baseOptions,
    maxAge: ACCESS_COOKIE_MAX_AGE_MS,
  });

  res.cookie('refreshToken', refreshToken, {
    ...baseOptions,
    maxAge: REFRESH_COOKIE_MAX_AGE_MS,
  });
};

/**
 * Clears accessToken and refreshToken cookies from the response.
 */
const clearAuthCookies = (res) => {
  const baseOptions = getBaseCookieOptions();

  res.clearCookie('accessToken', baseOptions);
  res.clearCookie('refreshToken', baseOptions);
};

module.exports = {
  setAuthCookies,
  clearAuthCookies,
};
