import { crudFactory } from '../../utils/crudFactory.js';
import { staffSchema } from '../../models/hrModels/hrModel.js';

const ctrl = crudFactory(staffSchema, 'Staff');

export const getAll  = ctrl.getAll;
export const getById = ctrl.getById;
export const update  = ctrl.update;
export const remove  = ctrl.delete;

export const create = async (req, res) => {
  try {
    const db = req.tenant.db;
    let Staff;
    try { Staff = db.model('Staff'); }
    catch { Staff = db.model('Staff', staffSchema); }

    const staffData = { ...req.body };

    if (req.files) {
      staffData.files = {};
      if (req.files.staff_photo?.[0]) {
        staffData.files.staff_photo = req.files.staff_photo[0].path;
      }
      if (req.files.documents?.[0]) {
        staffData.files.documents = req.files.documents[0].path;
      }
    }

    if (staffData.email) {
      const existing = await Staff.findOne({ email: staffData.email });
      if (existing) {
        return res.status(409).json({
          success: false,
          message: `Email '${staffData.email}' already exists`
        });
      }
    }

    const staff = await Staff.create(staffData);
    res.status(201).json({ success: true, message: 'Staff created successfully', data: staff });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({ success: false, message: 'Duplicate entry — email already exists' });
    }
    res.status(500).json({ success: false, message: err.message });
  }
};
