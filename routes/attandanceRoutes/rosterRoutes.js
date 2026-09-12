import express from 'express';
import { getRoster, saveRoster } from '../../controllers/attendanceController/rosterController.js';

const router = express.Router();

router.get('/', getRoster);
router.post('/', saveRoster);

export default router;
