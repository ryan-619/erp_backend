import { crudFactory } from '../../utils/crudFactory.js';
import { promoteStudentsSchema } from '../../models/academicModels/classModel.js';
import { studentSchema } from '../../models/studentInformationModels/studentModel.js';

const ctrl = crudFactory(promoteStudentsSchema, 'PromoteStudents');

export const getAll  = ctrl.getAll;
export const getById = ctrl.getById;
export const update  = ctrl.update;
export const remove  = ctrl.delete;

const model = (db, name, schema) => {
  try { return db.model(name); } catch { return db.model(name, schema); }
};

// Promotion must actually MOVE the student, not just log the intent.
// Accepts a single { student_id } or a batch { student_ids: [...] }.
// Writes the promotion record(s) AND updates each student's class/section.
export const create = async (req, res) => {
  try {
    const { from_class, to_class, to_section, session } = req.body;
    const ids = Array.isArray(req.body.student_ids) && req.body.student_ids.length
      ? req.body.student_ids
      : (req.body.student_id ? [req.body.student_id] : []);

    if (!ids.length) return res.status(400).json({ success: false, message: 'student_id or student_ids[] is required' });
    if (!to_class) return res.status(400).json({ success: false, message: 'to_class is required' });

    const db = req.tenant.db;
    const Promote = model(db, 'PromoteStudents', promoteStudentsSchema);
    const Student = model(db, 'Student', studentSchema);

    // 1) record the promotion history
    const records = await Promote.insertMany(
      ids.map((student_id) => ({ student_id, from_class, to_class, session })),
      { ordered: false },
    ).catch((e) => e.insertedDocs || []);

    // 2) actually place the students in the new class
    const update = { class_name: to_class };
    if (to_section) update.section = to_section;
    const moved = await Student.updateMany(
      { _id: { $in: ids }, deleted_at: null },
      { $set: update },
    );

    res.status(201).json({
      success: true,
      message: `Promoted ${moved.modifiedCount} student(s) to ${to_class}${to_section ? ' · ' + to_section : ''}`,
      data: {
        promoted: moved.modifiedCount,
        requested: ids.length,
        records: Array.isArray(records) ? records.length : 0,
      },
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};
