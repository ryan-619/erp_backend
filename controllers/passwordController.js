// ====================================================================
// Password management
//
// Every school ERP needs two of these and this one had neither:
//
//   • change-password — a signed-in user rotates their own password,
//     proving they know the current one.
//   • reset-password  — an administrator sets a new password for someone
//     who has lost theirs. This is the daily reality of a school office:
//     a teacher forgets their login and the clerk has to fix it now.
//
// Accounts live in four places (super admins and admins in the central
// DB, staff and students in the tenant DB), so both handlers resolve the
// account through one lookup table keyed by role.
// ====================================================================

import bcrypt from 'bcryptjs';
import { getCentralDB } from '../config/centralDB.js';
import { adminSchema, superAdminSchema } from '../models/centralModels.js';
import { staffSchema } from '../models/hrModels/hrModel.js';
import { studentSchema } from '../models/studentInformationModels/studentModel.js';

const BCRYPT_ROUNDS = Number(process.env.BCRYPT_ROUNDS) || 10;
const MIN_LENGTH = 8;

const model = (db, name, schema) => {
  try { return db.model(name); } catch { return db.model(name, schema); }
};

// role → the collection that holds it, and which DB that collection is in.
const ACCOUNTS = {
  superadmin: (req) => model(getCentralDB(),  'SuperAdmin', superAdminSchema),
  admin:      (req) => model(getCentralDB(),  'Admin',      adminSchema),
  staff:      (req) => model(req.tenant?.db,  'Staff',      staffSchema),
  student:    (req) => model(req.tenant?.db,  'Student',    studentSchema),
};

// Weak passwords are the single most common way a school ERP gets
// breached — every account here can read children's personal data.
const weakness = (password) => {
  if (typeof password !== 'string' || password.length < MIN_LENGTH)
    return `Password must be at least ${MIN_LENGTH} characters`;
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password))
    return 'Password must contain at least one letter and one number';
  return null;
};

// --------------------------------------------------------------------
// POST /users/change-password   (any signed-in user, own account only)
// body: { current_password, new_password }
// --------------------------------------------------------------------
export const changePassword = async (req, res) => {
  try {
    const { current_password, new_password } = req.body || {};
    if (!current_password || !new_password)
      return res.status(400).json({ success: false, message: 'current_password and new_password are required' });

    const problem = weakness(new_password);
    if (problem) return res.status(400).json({ success: false, message: problem });

    if (current_password === new_password)
      return res.status(400).json({ success: false, message: 'New password must be different from the current one' });

    const resolve = ACCOUNTS[req.user?.role];
    if (!resolve) return res.status(400).json({ success: false, message: `Unsupported account type: ${req.user?.role}` });

    const Model = resolve(req);
    if (!Model) return res.status(400).json({ success: false, message: 'Could not resolve your account' });

    const account = await Model.findById(req.user.id);
    if (!account) return res.status(404).json({ success: false, message: 'Account not found' });

    if (!account.password || !(await bcrypt.compare(current_password, account.password)))
      return res.status(401).json({ success: false, message: 'Current password is incorrect' });

    // Targeted $set rather than .save(): imported records may be missing
    // fields the schema marks required, and a password change must not be
    // held hostage by unrelated validation debt.
    await Model.updateOne({ _id: account._id }, { $set: { password: await bcrypt.hash(new_password, BCRYPT_ROUNDS) } });

    res.json({ success: true, message: 'Password changed. Sign in again with your new password.' });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
};

// --------------------------------------------------------------------
// POST /users/reset-password   (admin / superadmin only)
// body: { role, email | id, new_password }
// --------------------------------------------------------------------
export const resetPassword = async (req, res) => {
  try {
    const { role, email, id, new_password } = req.body || {};
    if (!role || (!email && !id) || !new_password)
      return res.status(400).json({ success: false, message: 'role, new_password and one of email/id are required' });

    const problem = weakness(new_password);
    if (problem) return res.status(400).json({ success: false, message: problem });

    const resolve = ACCOUNTS[role];
    if (!resolve) return res.status(400).json({ success: false, message: `Unsupported account type: ${role}` });

    // An admin must not be able to seize the super admin account — that
    // would turn "reset a forgotten password" into privilege escalation.
    if (role === 'superadmin' && req.user?.role !== 'superadmin')
      return res.status(403).json({ success: false, message: 'Only a super admin can reset a super admin password' });

    const Model = resolve(req);
    if (!Model) return res.status(400).json({ success: false, message: 'Could not resolve the target account' });

    const account = id
      ? await Model.findById(id)
      : await Model.findOne({ email: String(email).toLowerCase() });
    if (!account) return res.status(404).json({ success: false, message: 'Account not found' });

    await Model.updateOne({ _id: account._id }, { $set: { password: await bcrypt.hash(new_password, BCRYPT_ROUNDS) } });

    res.json({
      success: true,
      message: `Password reset for ${account.email || account._id}. Ask them to sign in with it and change it.`,
    });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
};
