import jwt from 'jsonwebtoken';
import { User } from '../models/index.js';
import { JWT_SECRET } from '../config/security.js';

export async function requireAuth(req, res, next) {
  try {
    const token = req.cookies?.finance_session;

    if (!token) {
      return res.status(401).json({ success: false, message: 'Login required' });
    }

    const payload = jwt.verify(token, JWT_SECRET);
    const user = await User.findByPk(payload.id);

    if (!user) {
      return res.status(401).json({ success: false, message: 'Login required' });
    }

    req.user = user;
    next();
  } catch (error) {
    res.clearCookie('finance_session', {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
    });
    return res.status(401).json({ success: false, message: 'Login required' });
  }
}
