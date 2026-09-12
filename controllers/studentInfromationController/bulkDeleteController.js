import { studentSchema } from '../../models/studentInformationModels/studentModel.js';

export const bulkDelete = async (req, res) => {
  try {
    const { ids } = req.body;
    if (!ids || !Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ success: false, message: 'ids array is required' });
    }
    const db = req.tenant.db;
    let Student;
    try { Student = db.model('Student'); } catch { Student = db.model('Student', studentSchema); }
    // Soft delete — recoverable, keeps fee/exam/attendance history intact.
    const result = await Student.updateMany(
      { _id: { $in: ids }, deleted_at: null },
      { $set: { deleted_at: new Date() } },
      { strict: false }
    );
    res.json({ success: true, message: `${result.modifiedCount} students deleted` });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
};
