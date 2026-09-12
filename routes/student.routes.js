import express from 'express';
import { crudFactory } from '../utils/crudFactory.js';
import { studentSchema } from '../models/studentInformationModels/studentModel.js';
import { scopeToOwnRecord } from '../middleware/authMiddleware.js';

const router = express.Router();
const ctrl = crudFactory(studentSchema, 'Student');

// A student/parent reading the directory sees only their own row — this is
// a list of minors' addresses and guardian phone numbers, not public data.
router.get('/students',       scopeToOwnRecord, ctrl.getAll);
router.get('/students/:id',   scopeToOwnRecord, ctrl.getById);
router.post('/students',      ctrl.create);
router.put('/students/:id',   ctrl.update);
router.delete('/students/:id', ctrl.delete);

export default router;
