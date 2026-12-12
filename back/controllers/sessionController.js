import { issueCsrfToken } from '../middleware/csrf.js';

export function csrf(req, res) {
  const csrfToken = issueCsrfToken(res);
  res.set('Cache-Control', 'no-store');
  res.json({ success: true, data: { csrfToken } });
}
