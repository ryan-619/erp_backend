import express from 'express';
import { upload } from '../../middleware/contentUpload.js';
import { getAll, getById, create, update, remove } from '../../controllers/frontCmsController/mediaManagerController.js';

const router = express.Router();

router.get('/',        getAll);
router.post('/',      upload.single('file'), create);
router.get('/:id',     getById);
router.put('/:id',     update);
router.delete('/:id',  remove);

export default router;
