// ====================================================================
// Marks-entry roster — enter marks for a whole class in one grid.
//   GET  /api/exam/marks-roster?exam_group_id&subject_id&class_name&section
//        → every student in the class + their mark for this exam+subject
//   POST /api/exam/marks-roster { exam_group_id, subject_id, marks:[{student_id,marks_obtained,total_marks}] }
//        → idempotent bulk upsert (one result per student per exam+subject)
// ====================================================================

import { examResultSchema } from '../../models/examinationModels/examinationModel.js';
import { studentSchema } from '../../models/studentInformationModels/studentModel.js';

const model = (db, name, schema) => {
  try { return db.model(name); } catch { return db.model(name, schema); }
};
const num = (v) => (v === '' || v === null || v === undefined || isNaN(Number(v)) ? undefined : Number(v));

export const getMarksRoster = async (req, res) => {
  try {
    const { exam_group_id, subject_id, class_name, section } = req.query;
    if (!exam_group_id || !subject_id || !class_name) {
      return res.status(400).json({ success: false, message: 'exam_group_id, subject_id and class_name are required' });
    }

    const db = req.tenant.db;
    const Student = model(db, 'Student', studentSchema);
    const ExamResult = model(db, 'ExamResult', examResultSchema);

    // Soft-deleted students must not turn up in the marks-entry grid.
    const studentFilter = { class_name, status: { $ne: 'disabled' }, deleted_at: null };
    if (section) studentFilter.section = section;
    const students = await Student.find(studentFilter).sort({ roll_number: 1 }).select('name roll_number');

    const results = await ExamResult.find({
      exam_group_id, subject_id, student_id: { $in: students.map((s) => s._id) },
    });
    const map = new Map(results.map((r) => [String(r.student_id), r]));

    const roster = students.map((s) => {
      const r = map.get(String(s._id));
      return {
        student_id: s._id,
        name: [s.name?.first, s.name?.last].filter(Boolean).join(' ') || 'Unnamed',
        roll_number: s.roll_number || '',
        marks_obtained: r?.marks_obtained ?? '',
        total_marks: r?.total_marks ?? '',
        result_id: r?._id || null,
      };
    });

    res.json({ success: true, data: { exam_group_id, subject_id, class_name, section: section || null, count: roster.length, entered: results.length, students: roster } });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
};

export const saveMarksRoster = async (req, res) => {
  try {
    const { exam_group_id, subject_id, marks } = req.body;
    if (!exam_group_id || !subject_id || !Array.isArray(marks)) {
      return res.status(400).json({ success: false, message: 'exam_group_id, subject_id and marks[] are required' });
    }

    const db = req.tenant.db;
    const ExamResult = model(db, 'ExamResult', examResultSchema);

    const ops = marks
      .filter((m) => m.student_id && (num(m.marks_obtained) !== undefined || num(m.total_marks) !== undefined))
      .map((m) => ({
        updateOne: {
          filter: { exam_group_id, subject_id, student_id: m.student_id },
          update: { $set: { marks_obtained: num(m.marks_obtained), total_marks: num(m.total_marks) } },
          upsert: true,
        },
      }));
    if (!ops.length) return res.status(400).json({ success: false, message: 'No marks to save' });

    const result = await ExamResult.bulkWrite(ops, { ordered: false });
    res.json({ success: true, message: `Marks saved for ${ops.length} student(s)`, data: { saved: ops.length, created: result.upsertedCount, updated: result.modifiedCount } });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
};
