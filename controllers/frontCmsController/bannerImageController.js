import { crudFactory } from '../../utils/crudFactory.js';
import { bannerImageSchema } from '../../models/frontCmsModels/frontCmsModel.js';

const ctrl = crudFactory(bannerImageSchema, 'BannerImage');
export const getAll  = ctrl.getAll;
export const getById = ctrl.getById;
export const update  = ctrl.update;
export const remove  = ctrl.delete;

export const create = async (req, res) => {
  try {
    const db = req.tenant.db;
    let BannerImage;
    try { BannerImage = db.model('BannerImage'); }
    catch { BannerImage = db.model('BannerImage', bannerImageSchema); }

    const data = { ...req.body };
    if (req.file) data.image_url = req.file.path;

    const banner = await BannerImage.create(data);
    res.status(201).json({ success: true, message: 'Banner image created successfully', data: banner });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};
