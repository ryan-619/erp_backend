import express from 'express';
import { getStaffRoster, saveStaffRoster } from '../../controllers/hrController/staffRosterController.js';

const router = express.Router();
router.get('/', getStaffRoster);
router.post('/', saveStaffRoster);
export default router;
