import express from 'express';
import {
  signupAdmin, loginAdmin, signupStaff, loginStaff,
  signupStudent, loginStudent, signupParent, loginParent,
  logoutAdmin, logoutStaff, logoutStudent, logoutParent,
} from '../controllers/users.controller.js';
import { changePassword, resetPassword } from '../controllers/passwordController.js';
import { authMiddleware, superAdminOnly, adminOrHigher } from '../middleware/authMiddleware.js';

const router = express.Router();

// Password management — a signed-in user rotates their own; an
// administrator resets one for a person who has been locked out.
router.post('/change-password', authMiddleware, changePassword);
router.post('/reset-password',  authMiddleware, adminOrHigher, resetPassword);

// Privileged accounts must be provisioned by an existing administrator —
// they are NOT open self-registration endpoints.
//   • Admin  accounts  → only a Super Admin may create them.
//   • Staff  accounts  → an Admin (or higher) may create them.
router.post('/admin/signup',   authMiddleware, superAdminOnly, signupAdmin);
router.post('/admin/login',    loginAdmin);
router.post('/admin/logout',   logoutAdmin);
router.post('/staff/signup',   authMiddleware, adminOrHigher, signupStaff);
router.post('/staff/login',    loginStaff);
router.post('/staff/logout',   logoutStaff);

// Student / Parent self-service registration remains open (portal / admissions).
router.post('/student/signup', signupStudent);
router.post('/student/login',  loginStudent);
router.post('/student/logout', logoutStudent);
router.post('/parent/signup',  signupParent);
router.post('/parent/login',   loginParent);
router.post('/parent/logout',  logoutParent);

export default router;
