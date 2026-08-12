import { crudFactory } from '../../utils/crudFactory.js';
import { uploadShareContentSchema } from '../../models/downloadModels/downloadModel.js';

const ctrl = crudFactory(uploadShareContentSchema, 'UploadShareContent');

export const getAll  = ctrl.getAll;
export const getById = ctrl.getById;
export const update  = ctrl.update;
export const remove  = ctrl.delete;

export const create = async (req, res) => {
  try {
    const db = req.tenant.db;
    let UploadShareContent;
    try { UploadShareContent = db.model('UploadShareContent'); }
    catch { UploadShareContent = db.model('UploadShareContent', uploadShareContentSchema); }

    const contentData = { ...req.body };

    if (req.file) {
      contentData.file_url = req.file.path; 
    }

    const content = await UploadShareContent.create(contentData);
    res.status(201).json({ success: true, message: 'Content uploaded successfully', data: content });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};
