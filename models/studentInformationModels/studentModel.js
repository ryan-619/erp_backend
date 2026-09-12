import mongoose from 'mongoose';

export const studentSchema = new mongoose.Schema({
  admission_no: { type: String, trim: true },
  roll_number: { type: String, trim: true },
  class_name:  { type: String, required: false},
  section:     { type: String },
  name: {
    first:  { type: String, required: true },
    middle: String,
    last:   String,
  },
  gender:         String,
  dob:            Date,
  blood_group:    String,
  religion:       String,
  caste:          String,
  mobile:         String,
  email:          { type: String, lowercase: true },
  password:       String,
  admission_date: Date,
  category:       String,
  house:          String,
  height:         String,   // free-form (e.g. "4'2") — not strictly numeric
  weight:         String,   // free-form (e.g. "34 kg")
  measurement_date: Date,
  father: { name: String, phone: String, occupation: String },
  mother: { name: String, phone: String, occupation: String },
  current_address:   String,
  permanent_address: String,
  bank: { account_no: String, name: String, ifsc: String },
  national_id:     String,
  local_id:        String,
  rte:             String,
  previous_school: String,
  note:            String,
  guardian: {
    name:        String,
    relation:    String,
    phone:       String,
    email:       String,
    occupation:  String,
    address:     String,
    photo:       String,
  },
  transport: {
    route_id:     { type: mongoose.Schema.Types.ObjectId, ref: 'TransportRoute' },
    pickup_point: String,
    fees_month:   String,
  },
  hostel: {
    hostel_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Hostel' },
    room_no:   String,
  },
  files: {
    student_photo: String,
    documents:     String,
  },
  role:   { type: String, default: 'student' },
  status: { type: String, enum: ['active', 'inactive', 'disabled'], default: 'active' },
}, { timestamps: true });

// NOTE: these use `partialFilterExpression` rather than `sparse: true`.
// A COMPOUND sparse index only skips a document when *every* indexed field
// is absent — so two students in the same class both missing a
// mobile/email/roll would collide on `{ field: null, class_name }`. That
// wrongly blocks enrolling multiple students who lack a phone/email (common
// in real schools). A partial index enforces uniqueness only for documents
// where the soft field is actually present and non-empty.
//
// `deleted_at` is part of each KEY for a second reason: deletes are soft
// (see utils/crudFactory.js), and a tombstone must not keep occupying a
// roll number. Live rows have no `deleted_at`, which indexes as null, so
// two live students still collide exactly as before; a deleted row indexes
// under its deletion Date, so it collides with nothing. Without this, a
// school that removes a student cannot re-admit anyone on that roll number
// and gets a 409 naming a record they can no longer see.
//
// MIGRATION: these index definitions changed shape. Mongo will not alter an
// existing index in place — drop the old ones once per database and let
// autoIndex rebuild them:
//   db.students.dropIndex('unique_roll_per_class')   // and email / mobile
studentSchema.index(
  { roll_number: 1, class_name: 1, deleted_at: 1 },
  {
    unique: true,
    name: 'unique_roll_per_class',
    partialFilterExpression: { roll_number: { $type: 'string' } },
  }
);
studentSchema.index(
  { email: 1, class_name: 1, deleted_at: 1 },
  {
    unique: true,
    name: 'unique_email_per_class',
    partialFilterExpression: { email: { $type: 'string' } },
  }
);

studentSchema.index(
  { mobile: 1, class_name: 1, deleted_at: 1 },
  {
    unique: true,
    name: 'unique_mobile_per_class',
    partialFilterExpression: { mobile: { $type: 'string' } },
  }
);

export const studentCategorySchema = new mongoose.Schema({
  category_name: { type: String, required: true },
}, { timestamps: true });

export const studentHouseSchema = new mongoose.Schema({
  house_name:  { type: String, required: true },
  house_color: String,
}, { timestamps: true });

export const disabledStudentSchema = new mongoose.Schema({
  student_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Student' },
  reason_id:  { type: mongoose.Schema.Types.ObjectId, ref: 'DisableReason' },
  date:        Date,
}, { timestamps: true });

export const disableReasonSchema = new mongoose.Schema({
  reason: { type: String, required: true },
}, { timestamps: true });

export const multiClassStudentSchema = new mongoose.Schema({
  student_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Student' },
  class_id:   { type: mongoose.Schema.Types.ObjectId, ref: 'Class' },
}, { timestamps: true });

export const onlineAdmissionSchema = new mongoose.Schema({
  class_name: String,
  name: { first: String, last: String },
  gender:  String,
  dob:     Date,
  mobile:  String,
  email:   { type: String, lowercase: true },
  guardian: { name: String, phone: String, email: String },
  documents:      String,
  guardian_photo: String,
  status: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending' },
}, { timestamps: true });