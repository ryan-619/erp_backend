import mongoose from 'mongoose';

export const examGroupSchema = new mongoose.Schema({
  exam_name: { type: String, required: true },
  session: String,
}, { timestamps: true });

export const examScheduleSchema = new mongoose.Schema({
  exam_group_id: { type: mongoose.Schema.Types.ObjectId, ref: 'ExamGroup' },
  subject_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject' },
  class_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Class' },
  date: Date,
  start_time: String,
  end_time: String,
  room: String,
}, { timestamps: true });

export const examResultSchema = new mongoose.Schema({
  exam_group_id: { type: mongoose.Schema.Types.ObjectId, ref: 'ExamGroup' },
  student_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Student' },
  subject_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject' },
  marks_obtained: { type: Number, min: 0 },
  total_marks: { type: Number, min: 0 },
}, { timestamps: true });

// marks_obtained must not exceed total_marks (validation errors surface as 400s).
examResultSchema.path('marks_obtained').validate(function (v) {
  return v == null || this.total_marks == null || v <= this.total_marks;
}, 'marks_obtained cannot exceed total_marks');
examResultSchema.index({ student_id: 1 });

// One authoritative result per student per exam-group per subject →
// idempotent marks-roster save.
examResultSchema.index(
  { exam_group_id: 1, student_id: 1, subject_id: 1 },
  { unique: true, name: 'unique_result_per_student_exam_subject' }
);

export const marksGradeSchema = new mongoose.Schema({
  grade_name: String,
  percent_from: Number,
  percent_to: Number,
  grade_point: Number,
}, { timestamps: true });

export const marksDivisionSchema = new mongoose.Schema({
  division_name: String,
  percent_from: Number,
  percent_to: Number,
}, { timestamps: true });

export const designMarksheetSchema = new mongoose.Schema({
  header: String,
  footer: String,
  school_logo: String,
  signature: String,
  template_config: mongoose.Schema.Types.Mixed,
}, { timestamps: true });

export const designAdmitCardSchema = new mongoose.Schema({
  header: String,
  school_logo: String,
  template_config: mongoose.Schema.Types.Mixed,
}, { timestamps: true });

