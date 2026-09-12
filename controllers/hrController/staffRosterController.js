// ====================================================================
// Staff attendance roster — the fast "mark all staff for a day" workflow.
//   GET  /api/hr/staff-attendance-roster?date&department_id
//   POST /api/hr/staff-attendance-roster { date, marks:[{staff_id,status}] }  (idempotent)
// ====================================================================

import { staffSchema, staffAttendanceSchema } from '../../models/hrModels/hrModel.js';

const model = (db, name, schema) => {
  try { return db.model(name); } catch { return db.model(name, schema); }
};
const VALID = new Set(['present', 'absent', 'late', 'excused', 'half-day', 'leave']);
const dayStart = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };

export const getStaffRoster = async (req, res) => {
  try {
    const { date, department_id } = req.query;
    if (!date) return res.status(400).json({ success: false, message: 'date is required' });

    const db = req.tenant.db;
    const Staff = model(db, 'Staff', staffSchema);
    const Attendance = model(db, 'StaffAttendance', staffAttendanceSchema);

    // Soft-deleted staff must not turn up on the attendance roster.
    const staffFilter = { status: { $ne: 'inactive' }, deleted_at: null };
    if (department_id) staffFilter.department_id = department_id;
    const staff = await Staff.find(staffFilter).sort({ name: 1 }).select('name employee_id department_id');

    const start = dayStart(date);
    const end = new Date(start); end.setHours(23, 59, 59, 999);
    const marks = await Attendance.find({ staff_id: { $in: staff.map((s) => s._id) }, date: { $gte: start, $lte: end } });
    const map = new Map(marks.map((m) => [String(m.staff_id), m]));

    const roster = staff.map((s) => {
      const m = map.get(String(s._id));
      return {
        staff_id: s._id,
        name: s.name || 'Unnamed',
        employee_id: s.employee_id || '',
        status: m?.status || 'present',
        marked: Boolean(m),
      };
    });

    res.json({ success: true, data: { date, count: roster.length, already_marked: marks.length > 0, staff: roster } });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
};

export const saveStaffRoster = async (req, res) => {
  try {
    const { date, marks } = req.body;
    if (!date || !Array.isArray(marks)) return res.status(400).json({ success: false, message: 'date and marks[] are required' });

    const db = req.tenant.db;
    const Attendance = model(db, 'StaffAttendance', staffAttendanceSchema);
    const day = dayStart(date);

    const ops = marks.filter((m) => m.staff_id && VALID.has(m.status)).map((m) => ({
      updateOne: {
        filter: { staff_id: m.staff_id, date: day },
        update: { $set: { status: m.status, date: day, marked_by: req.user?.email || 'system' } },
        upsert: true,
      },
    }));
    if (!ops.length) return res.status(400).json({ success: false, message: 'No valid marks to save' });

    const result = await Attendance.bulkWrite(ops, { ordered: false });
    res.json({ success: true, message: `Attendance saved for ${ops.length} staff`, data: { saved: ops.length, created: result.upsertedCount, updated: result.modifiedCount } });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
};
