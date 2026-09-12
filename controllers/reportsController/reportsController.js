// ====================================================================
// Reports module — aggregated analytics the plain CRUD lists can't give.
// Mirrors the high-value reports from mature school ERPs (result analysis,
// fee collection, student report) computed live from the tenant DB.
// ====================================================================

import { studentSchema } from '../../models/studentInformationModels/studentModel.js';
import { examResultSchema, marksGradeSchema } from '../../models/examinationModels/examinationModel.js';
import { collectFeesSchema } from '../../models/paymentModels/feesModel.js';
import { studentAttendanceSchema } from '../../models/attendanceModels/attendanceModel.js';

const model = (db, name, schema) => {
  try { return db.model(name); } catch { return db.model(name, schema); }
};
const round = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

// ---- Exam Result Analysis ("report card analysis") ------------------
// GET /api/reports/exam-analysis?exam_group_id&class_name&section&passing
export const examAnalysis = async (req, res) => {
  try {
    const { exam_group_id, class_name, section } = req.query;
    if (!exam_group_id || !class_name) {
      return res.status(400).json({ success: false, message: 'exam_group_id and class_name are required' });
    }
    const passing = Number(req.query.passing) || 33; // percentage

    const db = req.tenant.db;
    const Student = model(db, 'Student', studentSchema);
    const ExamResult = model(db, 'ExamResult', examResultSchema);
    const MarksGrade = model(db, 'MarksGrade', marksGradeSchema);

    const sfilter = { class_name, status: { $ne: 'disabled' }, deleted_at: null };
    if (section) sfilter.section = section;
    const students = await Student.find(sfilter).select('name roll_number');
    const ids = students.map((s) => s._id);

    const results = await ExamResult.find({ exam_group_id, student_id: { $in: ids } });
    const grades = (await MarksGrade.find()).sort((a, b) => (b.percent_from || 0) - (a.percent_from || 0));
    const gradeFor = (pct) => {
      const g = grades.find((x) => pct >= (x.percent_from ?? -1) && pct <= (x.percent_to ?? 101));
      return g ? g.grade_name : null;
    };

    // sum marks per student across subjects
    const byStudent = new Map();
    for (const r of results) {
      const k = String(r.student_id);
      const acc = byStudent.get(k) || { obtained: 0, max: 0, subjects: 0 };
      acc.obtained += Number(r.marks_obtained) || 0;
      acc.max += Number(r.total_marks) || 0;
      acc.subjects += 1;
      byStudent.set(k, acc);
    }

    let rows = students.map((s) => {
      const acc = byStudent.get(String(s._id)) || { obtained: 0, max: 0, subjects: 0 };
      const pct = acc.max > 0 ? round((acc.obtained / acc.max) * 100) : 0;
      return {
        student_id: s._id,
        name: [s.name?.first, s.name?.last].filter(Boolean).join(' ') || 'Unnamed',
        roll_number: s.roll_number || '',
        subjects: acc.subjects,
        obtained: acc.obtained,
        total: acc.max,
        percentage: pct,
        grade: acc.max > 0 ? gradeFor(pct) : null,
        result: acc.max > 0 ? (pct >= passing ? 'Pass' : 'Fail') : 'N/A',
      };
    });

    // rank only students who actually have marks, by percentage desc
    const marked = rows.filter((r) => r.total > 0).sort((a, b) => b.percentage - a.percentage);
    marked.forEach((r, i) => { r.rank = i + 1; });
    rows = rows.sort((a, b) => (b.percentage - a.percentage));

    const withMarks = marked.length;
    const pcts = marked.map((r) => r.percentage);
    const gradeDist = {};
    marked.forEach((r) => { if (r.grade) gradeDist[r.grade] = (gradeDist[r.grade] || 0) + 1; });

    res.json({
      success: true,
      data: {
        class_name, section: section || null,
        students: rows,
        stats: {
          total_students: students.length,
          appeared: withMarks,
          passed: marked.filter((r) => r.result === 'Pass').length,
          failed: marked.filter((r) => r.result === 'Fail').length,
          pass_percentage: withMarks ? round((marked.filter((r) => r.result === 'Pass').length / withMarks) * 100) : 0,
          average: withMarks ? round(pcts.reduce((a, b) => a + b, 0) / withMarks) : 0,
          highest: withMarks ? Math.max(...pcts) : 0,
          lowest: withMarks ? Math.min(...pcts) : 0,
          toppers: marked.slice(0, 3).map((r) => ({ name: r.name, percentage: r.percentage })),
          grade_distribution: Object.entries(gradeDist).map(([grade, count]) => ({ grade, count })),
        },
      },
    });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
};

// ---- Student Report -------------------------------------------------
// GET /api/reports/student?class_name&section&gender&category&status
export const studentReport = async (req, res) => {
  try {
    const db = req.tenant.db;
    const Student = model(db, 'Student', studentSchema);
    const filter = { deleted_at: null };
    for (const f of ['class_name', 'section', 'gender', 'category', 'status', 'house', 'religion']) {
      if (req.query[f]) filter[f] = req.query[f];
    }
    const students = await Student.find(filter)
      .sort({ class_name: 1, roll_number: 1 })
      .select('name roll_number admission_no class_name section gender mobile guardian.name guardian.phone status')
      .limit(2000);

    const byGender = {}; const byClass = {};
    students.forEach((s) => {
      const g = (s.gender || 'unspecified').toLowerCase();
      byGender[g] = (byGender[g] || 0) + 1;
      byClass[s.class_name || 'Unassigned'] = (byClass[s.class_name || 'Unassigned'] || 0) + 1;
    });

    res.json({
      success: true,
      data: {
        count: students.length,
        by_gender: Object.entries(byGender).map(([gender, count]) => ({ gender, count })),
        by_class: Object.entries(byClass).map(([class_name, count]) => ({ class_name, count })).sort((a, b) => b.count - a.count),
        students: students.map((s) => ({
          student_id: s._id,
          admission_no: s.admission_no || '',
          name: [s.name?.first, s.name?.last].filter(Boolean).join(' ') || 'Unnamed',
          roll_number: s.roll_number || '',
          class_name: s.class_name || '',
          section: s.section || '',
          gender: s.gender || '',
          mobile: s.mobile || '',
          guardian: s.guardian?.name || '',
          guardian_phone: s.guardian?.phone || '',
          status: s.status || 'active',
        })),
      },
    });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
};

// ---- Fee Collection Report ------------------------------------------
// GET /api/reports/fee-collection?from&to
export const feeCollection = async (req, res) => {
  try {
    const db = req.tenant.db;
    const CollectFees = model(db, 'CollectFees', collectFeesSchema);
    const q = { deleted_at: null };
    if (req.query.from || req.query.to) {
      q.payment_date = {};
      if (req.query.from) { const d = new Date(req.query.from); d.setHours(0, 0, 0, 0); q.payment_date.$gte = d; }
      if (req.query.to) { const d = new Date(req.query.to); d.setHours(23, 59, 59, 999); q.payment_date.$lte = d; }
    }
    const rows = await CollectFees.find(q).populate('student_id', 'name roll_number class_name').sort({ payment_date: -1 }).limit(5000);

    const byMode = {}; const byDay = {}; let total = 0;
    for (const r of rows) {
      const amt = Number(r.amount) || 0; total += amt;
      const mode = r.payment_mode || 'cash'; byMode[mode] = (byMode[mode] || 0) + amt;
      const day = r.payment_date ? new Date(r.payment_date).toISOString().slice(0, 10) : 'unknown';
      byDay[day] = (byDay[day] || 0) + amt;
    }
    res.json({
      success: true,
      data: {
        total: round(total),
        count: rows.length,
        by_mode: Object.entries(byMode).map(([mode, amount]) => ({ mode, amount: round(amount) })),
        by_day: Object.entries(byDay).map(([day, amount]) => ({ day, amount: round(amount) })).sort((a, b) => a.day.localeCompare(b.day)),
        payments: rows.slice(0, 500).map((r) => ({
          receipt_no: r.receipt_no || '',
          student: r.student_id ? [r.student_id.name?.first, r.student_id.name?.last].filter(Boolean).join(' ') : '—',
          class_name: r.student_id?.class_name || '',
          amount: round(Number(r.amount) || 0),
          mode: r.payment_mode || '',
          date: r.payment_date,
        })),
      },
    });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
};

// ---- Attendance Summary Report --------------------------------------
// GET /api/reports/attendance-summary?class_name&section&month=YYYY-MM
export const attendanceSummary = async (req, res) => {
  try {
    const { class_name, section, month } = req.query;
    if (!class_name || !month) return res.status(400).json({ success: false, message: 'class_name and month (YYYY-MM) are required' });

    const db = req.tenant.db;
    const Student = model(db, 'Student', studentSchema);
    const Attendance = model(db, 'StudentAttendance', studentAttendanceSchema);

    const sfilter = { class_name, status: { $ne: 'disabled' }, deleted_at: null };
    if (section) sfilter.section = section;
    const students = await Student.find(sfilter).select('name roll_number');
    const ids = students.map((s) => s._id);

    const start = new Date(month + '-01'); start.setHours(0, 0, 0, 0);
    const end = new Date(start); end.setMonth(end.getMonth() + 1);
    const marks = await Attendance.find({ student_id: { $in: ids }, attendance_date: { $gte: start, $lt: end } });

    const per = new Map();
    for (const m of marks) {
      const k = String(m.student_id);
      const acc = per.get(k) || { present: 0, absent: 0, late: 0, leave: 0, total: 0 };
      acc.total += 1;
      if (m.status === 'present') acc.present += 1;
      else if (m.status === 'absent') acc.absent += 1;
      else if (m.status === 'late') { acc.late += 1; acc.present += 1; }
      else if (m.status === 'leave' || m.status === 'excused') acc.leave += 1;
      else acc.present += 1;
      per.set(k, acc);
    }

    const rows = students.map((s) => {
      const a = per.get(String(s._id)) || { present: 0, absent: 0, late: 0, leave: 0, total: 0 };
      const pct = a.total > 0 ? round((a.present / a.total) * 100) : null;
      return {
        name: [s.name?.first, s.name?.last].filter(Boolean).join(' ') || 'Unnamed',
        roll_number: s.roll_number || '',
        present: a.present, absent: a.absent, leave: a.leave, marked_days: a.total,
        percentage: pct,
        shortage: pct != null && pct < 75,
      };
    });

    res.json({
      success: true,
      data: {
        class_name, section: section || null, month,
        students: rows,
        stats: {
          total_students: students.length,
          days_recorded: new Set(marks.map((m) => new Date(m.attendance_date).toISOString().slice(0, 10))).size,
          shortage_count: rows.filter((r) => r.shortage).length,
        },
      },
    });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
};
