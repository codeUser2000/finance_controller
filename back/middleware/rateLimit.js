import crypto from 'node:crypto';
import rateLimit from 'express-rate-limit';

function jsonHandler(message) {
  return (_req, res) => {
    res.status(429).json({ success: false, message });
  };
}

/** General API protection */
export const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
  handler: jsonHandler('Too many requests. Please try again later.'),
});

/** Stricter limits for login / register / 2FA verify */
export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  handler: jsonHandler('Too many auth attempts. Please try again later.'),
});

/** Additional cap for repeated guesses against one email across different IPs. */
export const loginAccountLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  keyGenerator: (req) => {
    const email = String(req.body?.email || '').trim().toLowerCase().slice(0, 320);
    return email
      ? `email:${crypto.createHash('sha256').update(email).digest('hex')}`
      : 'missing-email';
  },
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  handler: jsonHandler('Too many login attempts for this account. Please try again later.'),
});

/** Limit guesses for each short-lived pending 2FA login. */
export const twoFactorLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 8,
  keyGenerator: (req) => {
    const pendingToken = req.cookies?.finance_pending_2fa;
    return pendingToken
      ? `pending:${crypto.createHash('sha256').update(pendingToken).digest('hex')}`
      : 'missing-pending-login';
  },
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  handler: jsonHandler('Too many verification attempts. Please sign in again later.'),
});

/** Restrict repeated 2FA enable/disable code checks for each authenticated user. */
export const twoFactorUserLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 8,
  keyGenerator: (req) => `user:${req.user?.id || 'unknown'}`,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  handler: jsonHandler('Too many verification attempts. Please try again later.'),
});
