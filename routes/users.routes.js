import express from 'express';
import { signupAdmin, loginAdmin, signupStaff, loginStaff, signupStudent, loginStudent, signupParent, loginParent } from '../controllers/users.controller.js';
import { authMiddleware, superAdminOnly, adminOrHigher } from '../middleware/authMiddleware.js';

const router = express.Router();

// Privileged accounts must be provisioned by an existing administrator —
// they are NOT open self-registration endpoints.
//   • Admin  accounts  → only a Super Admin may create them.
//   • Staff  accounts  → an Admin (or higher) may create them.
router.post('/admin/signup',   authMiddleware, superAdminOnly, signupAdmin);
router.post('/admin/login',    loginAdmin);
router.post('/staff/signup',   authMiddleware, adminOrHigher, signupStaff);
router.post('/staff/login',    loginStaff);

// Student / Parent self-service registration remains open (portal / admissions).
router.post('/student/signup', signupStudent);
router.post('/student/login',  loginStudent);
router.post('/parent/signup',  signupParent);
router.post('/parent/login',   loginParent);

export default router;
