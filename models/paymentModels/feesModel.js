import mongoose from 'mongoose';

export const feesTypeSchema = new mongoose.Schema({
  fees_type_name: { type: String, required: true },
}, { timestamps: true });

export const feesGroupSchema = new mongoose.Schema({
  fees_group_name: { type: String, required: true },
  fees_group_type: String,
}, { timestamps: true });

export const feesMasterSchema = new mongoose.Schema({
  fees_group_id: { type: mongoose.Schema.Types.ObjectId, ref: 'FeesGroup' },
  class_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Class' },
  amount: { type: Number, min: 0 },
  due_date: Date,
  session: String,
}, { timestamps: true });

export const collectFeesSchema = new mongoose.Schema({
  student_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Student' },
  fees_master_id: { type: mongoose.Schema.Types.ObjectId, ref: 'FeesMaster' },
  amount: { type: Number, min: 0 },
  payment_date: Date,
  payment_mode: { type: String, enum: ['cash', 'online', 'cheque', 'bank'] },
  transaction_id: String,
  receipt_no: String,
}, { timestamps: true });
collectFeesSchema.index({ student_id: 1 });
// No two receipts share a number (only enforced where receipt_no is set).
// `deleted_at` is in the key so a voided (soft-deleted) payment releases
// its receipt number — live rows have no `deleted_at` and index as null, so
// two live receipts still collide. See studentModel.js for the same pattern.
// MIGRATION: db.collectfees.dropIndex('receipt_no_1') once, then autoIndex
// rebuilds it in the new shape.
collectFeesSchema.index(
  { receipt_no: 1, deleted_at: 1 },
  { unique: true, partialFilterExpression: { receipt_no: { $type: 'string' } } }
);

export const feesDiscountSchema = new mongoose.Schema({
  student_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Student' },
  discount_percent: { type: Number, min: 0, max: 100 },
  discount_amount: { type: Number, min: 0 },
  reason: String,
}, { timestamps: true });

export const feesCarryForwardSchema = new mongoose.Schema({
  student_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Student' },
  old_session: String,
  amount: Number,
  reason: String,
}, { timestamps: true });

export const feesReminderSchema = new mongoose.Schema({
  template: String,
  trigger_days_before: Number,
}, { timestamps: true });

export const offlineBankPaymentSchema = new mongoose.Schema({
  student_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Student' },
  amount: Number,
  bank_name: String,
  reference: String,
  date: Date,
}, { timestamps: true });

