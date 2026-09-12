import express from 'express';
import { examAnalysis, studentReport, feeCollection, attendanceSummary } from '../../controllers/reportsController/reportsController.js';

const router = express.Router();
router.get('/exam-analysis', examAnalysis);
router.get('/student', studentReport);
router.get('/fee-collection', feeCollection);
router.get('/attendance-summary', attendanceSummary);
export default router;
