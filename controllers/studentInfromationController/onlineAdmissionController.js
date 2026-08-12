import { crudFactory } from '../../utils/crudFactory.js';
import { onlineAdmissionSchema } from '../../models/studentInformationModels/studentModel.js';

const ctrl = crudFactory(onlineAdmissionSchema, 'OnlineAdmission');

export const getAll  = ctrl.getAll;
export const getById = ctrl.getById;
export const update  = ctrl.update;
export const remove  = ctrl.delete;


export const create = async (req, res) => {
  try {
    const db = req.tenant.db;
    let OnlineAdmission;
    try { OnlineAdmission = db.model('OnlineAdmission'); }
    catch { OnlineAdmission = db.model('OnlineAdmission', onlineAdmissionSchema); }

    const admissionData = { ...req.body };

    if (req.files) {
      if (req.files.guardian_photo?.[0]) {
        admissionData.guardian_photo = req.files.guardian_photo[0].path;
      }
      if (req.files.documents?.[0]) {
        admissionData.documents = req.files.documents[0].path;
      }
    }

    const admission = await OnlineAdmission.create(admissionData);
    res.status(201).json({ success: true, message: 'Online admission submitted successfully', data: admission });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};
