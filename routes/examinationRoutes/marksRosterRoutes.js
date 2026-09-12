import express from 'express';
import { getMarksRoster, saveMarksRoster } from '../../controllers/examinationController/marksRosterController.js';

const router = express.Router();
router.get('/', getMarksRoster);
router.post('/', saveMarksRoster);
export default router;
