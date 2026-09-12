import express from 'express';
import multer from 'multer';
import { importStudents } from '../../controllers/studentInfromationController/importController.js';

// Keep the CSV in memory (we parse the buffer directly, no disk/Cloudinary).
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 }, // 5 MB
});

const router = express.Router();
router.post('/', upload.single('file'), importStudents);

export default router;
