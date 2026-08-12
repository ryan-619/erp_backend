import { crudFactory } from '../../utils/crudFactory.js';
import { studentSchema } from '../../models/studentInformationModels/studentModel.js';

const ctrl = crudFactory(studentSchema, 'Student');

export const getAll  = ctrl.getAll;
export const getById = ctrl.getById;
export const update  = ctrl.update;
export const remove  = ctrl.delete;

export const create = async (req, res) => {
  try {
    const db = req.tenant.db;
    let Student;
    try { Student = db.model('Student'); }
    catch { Student = db.model('Student', studentSchema); }
    const studentData = { ...req.body };

    if (req.files) {
      studentData.files = {};

      if (req.files.student_photo?.[0]) {
        studentData.files.student_photo = req.files.student_photo[0].path;
      }
      if (req.files.guardian_photo?.[0]) {
        studentData.guardian = {
          ...studentData.guardian,
          photo: req.files.guardian_photo[0].path
        };
      }
      if (req.files.documents?.[0]) {
        studentData.files.documents = req.files.documents[0].path;
      }
    }
    if (studentData.roll_number && studentData.class_name) {
      const existing = await Student.findOne({
        roll_number: studentData.roll_number,
        class_name:  studentData.class_name
      });
      if (existing) {
        return res.status(409).json({
          success: false,
          message: `Roll number '${studentData.roll_number}' already exists in ${studentData.class_name}`
        });
      }
    }

    if (studentData.email && studentData.class_name) {
      const existing = await Student.findOne({
        email:      studentData.email,
        class_name: studentData.class_name
      });
      if (existing) {
        return res.status(409).json({
          success: false,
          message: `Email '${studentData.email}' already exists in ${studentData.class_name}`
        });
      }
    }

    if (studentData.mobile && studentData.class_name) {
      const existing = await Student.findOne({
        mobile:     studentData.mobile,
        class_name: studentData.class_name
      });
      if (existing) {
        return res.status(409).json({
          success: false,
          message: `Mobile '${studentData.mobile}' already exists in ${studentData.class_name}`
        });
      }
    }

    const student = await Student.create(studentData);

    res.status(201).json({
      success: true,
      message: 'Student created successfully',
      data: student
    });
  } catch (err) {
    if (err.code === 11000) {
      const keyValue = err.keyValue || {};
      const fields   = Object.keys(keyValue);
      return res.status(409).json({
        success: false,
        message: `Duplicate entry — ${fields.map(f => `${f}: '${keyValue[f]}'`).join(', ')}`
      });
    }
    res.status(500).json({ success: false, message: err.message });
  }
};