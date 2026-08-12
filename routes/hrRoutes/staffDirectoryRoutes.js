import express from 'express';
import { upload } from '../../middleware/contentUpload.js';
import { getAll, getById, create, update, remove } from '../../controllers/hrController/staffDirectoryController.js';

const router = express.Router();

router.get('/',        getAll);
router.post('/',      upload.fields([
  { name: 'staff_photo', maxCount: 1 },
  { name: 'documents',   maxCount: 5 }
]), create);
router.get('/:id',     getById);
router.put('/:id',     update);
router.delete('/:id',  remove);

export default router;
