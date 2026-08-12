import { crudFactory } from '../../utils/crudFactory.js';
import { mediaManagerSchema } from '../../models/frontCmsModels/frontCmsModel.js';

const ctrl = crudFactory(mediaManagerSchema, 'MediaManager');
export const getAll  = ctrl.getAll;
export const getById = ctrl.getById;
export const update  = ctrl.update;
export const remove  = ctrl.delete;

export const create = async (req, res) => {
  try {
    const db = req.tenant.db;
    let MediaManager;
    try { MediaManager = db.model('MediaManager'); }
    catch { MediaManager = db.model('MediaManager', mediaManagerSchema); }

    const data = { ...req.body };
    if (req.file) {
      data.file_url  = req.file.path;
      data.file_name = req.file.originalname;
      data.file_type = req.file.mimetype;
    }

    const media = await MediaManager.create(data);
    res.status(201).json({ success: true, message: 'Media uploaded successfully', data: media });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};
