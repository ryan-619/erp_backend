import express from 'express';
import { upload } from '../../middleware/contentUpload.js';
import { getAll, getById, create, update, remove } from '../../controllers/frontCmsController/bannerImageController.js';

const router = express.Router();

router.get('/',        getAll);
router.post('/',      upload.single('image'), create);
router.get('/:id',     getById);
router.put('/:id',     update);
router.delete('/:id',  remove);

export default router;
