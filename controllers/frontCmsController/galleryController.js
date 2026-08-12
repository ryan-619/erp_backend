import { crudFactory } from '../../utils/crudFactory.js';
import { gallerySchema } from '../../models/frontCmsModels/frontCmsModel.js';

const ctrl = crudFactory(gallerySchema, 'Gallery');
export const getAll  = ctrl.getAll;
export const getById = ctrl.getById;
export const update  = ctrl.update;
export const remove  = ctrl.delete;

export const create = async (req, res) => {
  try {
    const db = req.tenant.db;
    let Gallery;
    try { Gallery = db.model('Gallery'); }
    catch { Gallery = db.model('Gallery', gallerySchema); }

    const data = { ...req.body };
    if (req.file) data.image_url = req.file.path;

    const gallery = await Gallery.create(data);
    res.status(201).json({ success: true, message: 'Gallery item created successfully', data: gallery });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};
