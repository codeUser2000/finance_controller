import express from 'express';
import * as authController from '../controllers/authController.js';
import { requireAuth } from '../middleware/auth.js';
import {
  authLimiter,
  loginAccountLimiter,
  twoFactorLimiter,
  twoFactorUserLimiter,
} from '../middleware/rateLimit.js';
import * as sessionController from '../controllers/sessionController.js';

const router = express.Router();

router.get('/csrf', sessionController.csrf);
router.post('/logout', authController.logout);
router.post('/register', authLimiter, authController.register);
router.post('/login', authLimiter, loginAccountLimiter, authController.login);
router.get('/me', requireAuth, authController.me);
router.put('/me', requireAuth, authController.updateProfile);
router.post('/2fa/setup', requireAuth, authController.setup2fa);
router.post('/2fa/enable', requireAuth, twoFactorUserLimiter, authController.enable2fa);
router.post('/2fa/disable', requireAuth, twoFactorUserLimiter, authController.disable2fa);
router.post('/2fa/verify-login', authLimiter, twoFactorLimiter, authController.verifyLogin2fa);

export default router;
