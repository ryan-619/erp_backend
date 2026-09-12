// ====================================================================
// Dashboard controller
//
// Returns a real, aggregated snapshot of the current tenant's data for
// the admin dashboard: entity counts (KPIs), a students-by-class bar
// series, a gender/status distribution for a donut, and the most recently
// admitted students. Everything is computed live from the tenant DB — no
// mock data.
// ====================================================================

import { studentSchema } from '../../models/studentInformationModels/studentModel.js';
import { staffSchema } from '../../models/hrModels/hrModel.js';
import { classSchema, sectionSchema, subjectSchema } from '../../models/academicModels/classModel.js';

// Register (or reuse) a model on the tenant connection. Using the same
// (name, schema) pairs as the rest of the app guarantees we read the same
// collections the CRUD endpoints write to.
const model = (db, name, schema) => {
  try { return db.model(name); }
  catch { return db.model(name, schema); }
};

// Soft-deleted rows carry a `deleted_at` date (see utils/crudFactory.js).
// Equality against null matches both null and a missing field, so this is
// the one filter every read in this file has to carry.
const LIVE = { deleted_at: null };

export const getSummary = async (req, res) => {
  try {
    const db = req.tenant.db;
    const Student = model(db, 'Student', studentSchema);
    const Staff = model(db, 'Staff', staffSchema);
    const Class = model(db, 'Class', classSchema);
    const Section = model(db, 'Section', sectionSchema);
    const Subject = model(db, 'Subject', subjectSchema);

    const [
      students,
      staff,
      classes,
      sections,
      subjects,
      activeStudents,
      byClassRaw,
      byGenderRaw,
      recentStudents,
    ] = await Promise.all([
      // Every count here must exclude soft-deleted rows, so estimated
      // counts (which read collection metadata and cannot filter) are out:
      // a deleted student would otherwise keep inflating the headline
      // figures forever. `deleted_at: null` matches null AND missing.
      Student.countDocuments(LIVE),
      Staff.countDocuments(LIVE),
      Class.countDocuments(LIVE),
      Section.countDocuments(LIVE),
      Subject.countDocuments(LIVE),
      Student.countDocuments({ ...LIVE, status: 'active' }),
      Student.aggregate([
        { $match: LIVE },
        { $group: { _id: { $ifNull: ['$class_name', 'Unassigned'] }, value: { $sum: 1 } } },
        { $sort: { value: -1 } },
        { $limit: 8 },
      ]),
      Student.aggregate([
        { $match: LIVE },
        { $group: { _id: { $ifNull: ['$gender', 'Unspecified'] }, value: { $sum: 1 } } },
        { $sort: { value: -1 } },
      ]),
      Student.find(LIVE).sort({ createdAt: -1 }).limit(5).select('name class_name roll_number createdAt'),
    ]);

    const chartColors = ['chart-1', 'chart-2', 'chart-3', 'chart-4', 'chart-5'];

    const studentsByClass = byClassRaw.map((row) => ({
      label: row._id || 'Unassigned',
      value: row.value,
    }));

    const genderDistribution = byGenderRaw.map((row, i) => ({
      label: (row._id || 'Unspecified').toString().replace(/^\w/, (c) => c.toUpperCase()),
      value: row.value,
      color: chartColors[i % chartColors.length],
    }));

    const recent = recentStudents.map((s) => ({
      id: s._id,
      name: [s.name?.first, s.name?.last].filter(Boolean).join(' ') || 'Unnamed',
      class_name: s.class_name || '—',
      roll_number: s.roll_number || '—',
      createdAt: s.createdAt,
    }));

    res.json({
      success: true,
      data: {
        kpis: {
          students,
          staff,
          classes,
          subjects,
          sections,
          activeStudents,
        },
        studentsByClass,
        genderDistribution,
        recentStudents: recent,
      },
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};
