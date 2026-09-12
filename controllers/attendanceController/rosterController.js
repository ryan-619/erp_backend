// ====================================================================
// Attendance roster controller
//
// The fast "take attendance for a whole class" workflow:
//   GET  /api/attendance/roster?class_name&section&date
//        → every student in that class/section + their mark for the day,
//          defaulting to "present" (so the teacher only flips exceptions).
//   POST /api/attendance/roster  { class_name, section, date, marks:[{student_id,status}] }
//        → idempotent bulk upsert (one record per student per day).
// ====================================================================

import { studentAttendanceSchema } from '../../models/attendanceModels/attendanceModel.js';
import { studentSchema } from '../../models/studentInformationModels/studentModel.js';

const model = (db, name, schema) => {
  try { return db.model(name); }
  catch { return db.model(name, schema); }
};

const VALID = new Set(['present', 'absent', 'late', 'excused', 'half-day', 'leave']);

const dayRange = (date) => {
  const start = new Date(date); start.setHours(0, 0, 0, 0);
  const end = new Date(date); end.setHours(23, 59, 59, 999);
  return { start, end };
};

export const getRoster = async (req, res) => {
  try {
    const { class_name, section, date } = req.query;
    if (!class_name || !date) {
      return res.status(400).json({ success: false, message: 'class_name and date are required' });
    }

    const db = req.tenant.db;
    const Student = model(db, 'Student', studentSchema);
    const Attendance = model(db, 'StudentAttendance', studentAttendanceSchema);

    // `deleted_at: null` matches null AND missing — without it a removed
    // student keeps appearing on the roster to be marked.
    const studentFilter = { class_name, status: { $ne: 'disabled' }, deleted_at: null };
    if (section) studentFilter.section = section;

    const students = await Student.find(studentFilter)
      .sort({ roll_number: 1 })
      .select('name roll_number class_name section');

    const { start, end } = dayRange(date);
    const marks = await Attendance.find({
      student_id: { $in: students.map((s) => s._id) },
      attendance_date: { $gte: start, $lte: end },
      deleted_at: null,
    });
    const markMap = new Map(marks.map((m) => [String(m.student_id), m]));

    const roster = students.map((s) => {
      const m = markMap.get(String(s._id));
      return {
        student_id: s._id,
        name: [s.name?.first, s.name?.last].filter(Boolean).join(' ') || 'Unnamed',
        roll_number: s.roll_number || '',
        status: m?.status || 'present', // default present — flip only exceptions
        marked: Boolean(m),
        attendance_id: m?._id || null,
      };
    });

    res.json({
      success: true,
      data: {
        class_name,
        section: section || null,
        date,
        count: roster.length,
        already_marked: marks.length > 0,
        students: roster,
      },
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

export const saveRoster = async (req, res) => {
  try {
    const { class_name, section, date, period, marks } = req.body;
    if (!class_name || !date || !Array.isArray(marks)) {
      return res.status(400).json({ success: false, message: 'class_name, date and marks[] are required' });
    }

    const db = req.tenant.db;
    const Attendance = model(db, 'StudentAttendance', studentAttendanceSchema);
    const { start: day } = dayRange(date);

    const ops = marks
      .filter((m) => m.student_id && VALID.has(m.status))
      .map((m) => ({
        updateOne: {
          filter: { student_id: m.student_id, attendance_date: day },
          update: {
            $set: {
              status: m.status,
              class_name,
              section: section || undefined,
              period: period || undefined,
              marked_by: req.user?.email || req.user?.id || 'system',
              attendance_date: day,
              // The upsert matches on student+day regardless of soft-delete
              // state, so marking a day that was previously deleted has to
              // revive the row — otherwise the mark saves into a tombstone
              // and never shows up again on the roster.
              deleted_at: null,
            },
          },
          upsert: true,
        },
      }));

    if (!ops.length) {
      return res.status(400).json({ success: false, message: 'No valid marks to save' });
    }

    const result = await Attendance.bulkWrite(ops, { ordered: false });
    res.json({
      success: true,
      message: `Attendance saved for ${ops.length} student(s)`,
      data: {
        saved: ops.length,
        created: result.upsertedCount,
        updated: result.modifiedCount,
      },
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};
