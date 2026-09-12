import mongoose from 'mongoose';

export const studentAttendanceSchema = new mongoose.Schema({
  student_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true },
  attendance_date: {
    type: Date,
    required: true,
    // Normalize to midnight on ALL write paths (roster upsert + direct CRUD)
    // so the one-record-per-student-per-day unique index actually enforces.
    set: (v) => { const d = new Date(v); d.setHours(0, 0, 0, 0); return d; },
  },
  status: {
    type: String,
    enum: ['present', 'absent', 'late', 'excused', 'half-day', 'leave'],
    required: true,
  },
  class_name: String,               // matches how Student stores its class (string)
  class_id:   { type: mongoose.Schema.Types.ObjectId, ref: 'Class' }, // kept for back-compat
  section:    String,
  period:     String,               // null/absent => daily attendance
  marked_by:  String,
}, { timestamps: true });

// One authoritative record per student per day (daily attendance) → makes the
// roster save idempotent via upsert and prevents duplicate marks.
studentAttendanceSchema.index(
  { student_id: 1, attendance_date: 1 },
  { unique: true, name: 'unique_attendance_per_student_day' }
);

export const studentLeaveSchema = new mongoose.Schema({
  student_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Student' },
  from_date: Date,
  to_date: Date,
  reason: String,
  status: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending' },
}, { timestamps: true });


