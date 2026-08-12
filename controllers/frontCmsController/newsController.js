import { crudFactory } from '../../utils/crudFactory.js';
import { newsSchema } from '../../models/frontCmsModels/frontCmsModel.js';

const ctrl = crudFactory(newsSchema, 'News');
export const getAll  = ctrl.getAll;
export const getById = ctrl.getById;
export const update  = ctrl.update;
export const remove  = ctrl.delete;

export const create = async (req, res) => {
  try {
    const db = req.tenant.db;
    let News;
    try { News = db.model('News'); }
    catch { News = db.model('News', newsSchema); }

    const data = { ...req.body };
    if (req.file) data.image = req.file.path;

    const news = await News.create(data);
    res.status(201).json({ success: true, message: 'News created successfully', data: news });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};
