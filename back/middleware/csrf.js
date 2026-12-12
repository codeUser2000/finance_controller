import crypto from 'node:crypto';
import { JWT_SECRET } from '../config/security.js';

const CSRF_COOKIE = 'finance_csrf';
const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const production = process.env.NODE_ENV === 'production';

function signNonce(nonce) {
  return crypto.createHmac('sha256', JWT_SECRET).update(`csrf:${nonce}`).digest('hex');
}

function safeEqual(left, right) {
  const leftBuffer = Buffer.from(String(left || ''));
  const rightBuffer = Buffer.from(String(right || ''));
  return leftBuffer.length === rightBuffer.length && crypto.timingSafeEqual(leftBuffer, rightBuffer);
}

export function issueCsrfToken(res) {
  const nonce = crypto.randomBytes(32).toString('hex');
  const token = `${nonce}.${signNonce(nonce)}`;
  res.cookie(CSRF_COOKIE, token, {
    httpOnly: false,
    secure: production,
    sameSite: 'lax',
    path: '/',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
  return token;
}

function isValidToken(token) {
  const [nonce, signature, extra] = String(token || '').split('.');
  if (!nonce || !signature || extra || !/^[a-f0-9]{64}$/.test(nonce)) return false;
  return safeEqual(signature, signNonce(nonce));
}

export function csrfProtection(req, res, next) {
  if (!MUTATING_METHODS.has(req.method)) return next();

  const cookieToken = req.cookies?.[CSRF_COOKIE];
  const headerToken = req.get('x-csrf-token');
  if (!cookieToken || !headerToken || !safeEqual(cookieToken, headerToken) || !isValidToken(cookieToken)) {
    return res.status(403).json({ success: false, message: 'Invalid CSRF token' });
  }

  next();
}

