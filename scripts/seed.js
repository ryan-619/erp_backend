// ====================================================================
// Seed / Bootstrap script
//
// Creates the minimum records required to actually use the ERP:
//   1. A central "School" tenant registered at DEFAULT_SCHOOL_DOMAIN
//      (defaults to "localhost") pointing at TENANT_MONGO_URI. Without
//      this record the tenantResolver middleware returns 404 for every
//      tenant-scoped request.
//   2. A SuperAdmin (central DB)  — logs in at POST /api/auth/login
//   3. An Admin      (central DB)  — logs in at POST /users/admin/login
//   4. A demo Staff  (tenant  DB)  — logs in at POST /users/staff/login
//   5. A demo Student (tenant  DB)  — logs in at POST /users/student/login
//
// Credentials are read from env with sensible dev defaults and printed
// at the end. Re-running is idempotent (upserts by email/domain).
//
// Usage:  npm run seed
// ====================================================================

import 'dotenv/config';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';

import { schoolSchema, superAdminSchema, adminSchema } from '../models/centralModels.js';
import { staffSchema } from '../models/hrModels/hrModel.js';
import { studentSchema } from '../models/studentInformationModels/studentModel.js';
import { classSchema, sectionSchema, subjectSchema } from '../models/academicModels/classModel.js';

const {
  CENTRAL_MONGO_URI,
  TENANT_MONGO_URI,
  DEFAULT_SCHOOL_DOMAIN = 'localhost',
  BCRYPT_ROUNDS = '10',
  SEED_SUPERADMIN_EMAIL = 'superadmin@school.test',
  SEED_SUPERADMIN_PASSWORD = 'Admin@123',
  SEED_ADMIN_EMAIL = 'admin@school.test',
  SEED_ADMIN_PASSWORD = 'Admin@123',
  SEED_STAFF_EMAIL = 'staff@school.test',
  SEED_STAFF_PASSWORD = 'Staff@123',
  SEED_STUDENT_EMAIL = 'student@school.test',
  SEED_STUDENT_PASSWORD = 'Student@123',
} = process.env;

if (!CENTRAL_MONGO_URI) throw new Error('CENTRAL_MONGO_URI is required in .env');
if (!TENANT_MONGO_URI) throw new Error('TENANT_MONGO_URI is required in .env');

const rounds = Number(BCRYPT_ROUNDS);
const hash = (pw) => bcrypt.hash(pw, rounds);

async function upsertByEmail(Model, email, doc) {
  const existing = await Model.findOne({ email: email.toLowerCase() });
  if (existing) {
    Object.assign(existing, doc);
    await existing.save();
    return { doc: existing, created: false };
  }
  const created = await Model.create({ ...doc, email: email.toLowerCase() });
  return { doc: created, created: true };
}

async function run() {
  const central = await mongoose.createConnection(CENTRAL_MONGO_URI).asPromise();
  const tenant = await mongoose.createConnection(TENANT_MONGO_URI).asPromise();

  const School = central.model('School', schoolSchema);
  const SuperAdmin = central.model('SuperAdmin', superAdminSchema);
  const Admin = central.model('Admin', adminSchema);
  const Staff = tenant.model('Staff', staffSchema);
  const Student = tenant.model('Student', studentSchema);
  const Class = tenant.model('Class', classSchema);
  const Section = tenant.model('Section', sectionSchema);
  const Subject = tenant.model('Subject', subjectSchema);

  // 1. School (tenant registry) — keyed by domain
  let school = await School.findOne({ domain: DEFAULT_SCHOOL_DOMAIN });
  if (school) {
    school.mongo_uri = TENANT_MONGO_URI;
    school.status = 'active';
    await school.save();
  } else {
    school = await School.create({
      school_name: 'Demo School',
      domain: DEFAULT_SCHOOL_DOMAIN,
      mongo_uri: TENANT_MONGO_URI,
      status: 'active',
    });
  }

  // 2. SuperAdmin
  const sa = await upsertByEmail(SuperAdmin, SEED_SUPERADMIN_EMAIL, {
    name: 'Super Admin',
    password: await hash(SEED_SUPERADMIN_PASSWORD),
    status: 'active',
  });

  // 3. Admin (central), linked to the school
  const admin = await upsertByEmail(Admin, SEED_ADMIN_EMAIL, {
    name: 'School Admin',
    password: await hash(SEED_ADMIN_PASSWORD),
    school_id: school._id,
    status: 'active',
  });

  // 4. Demo staff (tenant)
  const staff = await upsertByEmail(Staff, SEED_STAFF_EMAIL, {
    name: 'Demo Teacher',
    password: await hash(SEED_STAFF_PASSWORD),
    role: 'staff',
    status: 'active',
  });

  // 5. Demo student (tenant)
  const existingStudent = await Student.findOne({ email: SEED_STUDENT_EMAIL.toLowerCase() });
  const studentDoc = {
    name: { first: 'Demo', last: 'Student' },
    email: SEED_STUDENT_EMAIL.toLowerCase(),
    password: await hash(SEED_STUDENT_PASSWORD),
    class_name: 'Class 1',
    roll_number: '1',
    role: 'student',
    status: 'active',
  };
  if (existingStudent) {
    Object.assign(existingStudent, studentDoc);
    await existingStudent.save();
  } else {
    await Student.create(studentDoc);
  }

  // 6. Demo academic data + a spread of students (only when the school is
  //    nearly empty, so re-running seed does not pile up duplicates).
  const subjectCount = await Subject.estimatedDocumentCount();
  if (subjectCount === 0) {
    const classNames = ['Class 1', 'Class 2', 'Class 3', 'Class 4'];
    const classDocs = {};
    for (const name of classNames) {
      classDocs[name] = await Class.findOneAndUpdate(
        { class_name: name },
        { class_name: name },
        { upsert: true, new: true },
      );
    }

    for (const name of classNames) {
      for (const sec of ['A', 'B']) {
        const exists = await Section.findOne({ section_name: sec, class_id: classDocs[name]._id });
        if (!exists) await Section.create({ section_name: sec, class_id: classDocs[name]._id });
      }
    }

    const subjects = [
      ['Mathematics', 'MATH'], ['English', 'ENG'], ['Science', 'SCI'],
      ['History', 'HIST'], ['Geography', 'GEO'],
    ];
    for (const [subject_name, subject_code] of subjects) {
      const exists = await Subject.findOne({ subject_name });
      if (!exists) await Subject.create({ subject_name, subject_code, class_id: classDocs['Class 1']._id });
    }

    const demoStudents = [
      { first: 'Aarav', last: 'Sharma', gender: 'male', class_name: 'Class 1', roll_number: '101' },
      { first: 'Diya', last: 'Patel', gender: 'female', class_name: 'Class 1', roll_number: '102' },
      { first: 'Vivaan', last: 'Gupta', gender: 'male', class_name: 'Class 2', roll_number: '201' },
      { first: 'Ananya', last: 'Singh', gender: 'female', class_name: 'Class 2', roll_number: '202' },
      { first: 'Reyansh', last: 'Kumar', gender: 'male', class_name: 'Class 3', roll_number: '301' },
      { first: 'Ishita', last: 'Verma', gender: 'female', class_name: 'Class 3', roll_number: '302' },
      { first: 'Kabir', last: 'Reddy', gender: 'male', class_name: 'Class 4', roll_number: '401' },
      { first: 'Saanvi', last: 'Nair', gender: 'female', class_name: 'Class 4', roll_number: '402' },
    ];
    for (const s of demoStudents) {
      const exists = await Student.findOne({ roll_number: s.roll_number, class_name: s.class_name });
      if (!exists) {
        await Student.create({
          name: { first: s.first, last: s.last },
          gender: s.gender,
          class_name: s.class_name,
          roll_number: s.roll_number,
          admission_date: new Date(),
          role: 'student',
          status: 'active',
        });
      }
    }
    console.log(`Demo data: ${classNames.length} classes, sections, ${subjects.length} subjects, ${demoStudents.length} students`);
  }

  console.log('\n✅ Seed complete\n');
  console.log(`School registered:  domain="${school._id ? DEFAULT_SCHOOL_DOMAIN : ''}"  (tenant DB: ${TENANT_MONGO_URI})`);
  console.log('\nLogin credentials (change these in production!):');
  console.table({
    SuperAdmin: { email: SEED_SUPERADMIN_EMAIL, password: SEED_SUPERADMIN_PASSWORD, endpoint: 'POST /api/auth/login' },
    Admin: { email: SEED_ADMIN_EMAIL, password: SEED_ADMIN_PASSWORD, endpoint: 'POST /users/admin/login' },
    Staff: { email: SEED_STAFF_EMAIL, password: SEED_STAFF_PASSWORD, endpoint: 'POST /users/staff/login' },
    Student: { email: SEED_STUDENT_EMAIL, password: SEED_STUDENT_PASSWORD, endpoint: 'POST /users/student/login' },
  });
  console.log(`\nCreated flags → superadmin:${sa.created} admin:${admin.created} staff:${staff.created}\n`);

  await central.close();
  await tenant.close();
  process.exit(0);
}

run().catch((err) => {
  console.error('❌ Seed failed:', err);
  process.exit(1);
});
