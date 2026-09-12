// ====================================================================
// Smart School (MySQL) → our MongoDB importer.
//
// Migrates the core entities from a Smart School SQL dump into this app's
// Mongoose models. Students live across students + student_session (+ classes
// / sections), so we join them to resolve each student's class/section.
//
// Usage:
//   TENANT_MONGO_URI="mongodb://127.0.0.1:27018/demo_school_db" \
//   node scripts/import-smartschool.js "/path/to/dump.sql"
//
// Idempotent-ish: it wipes students/classes/sections/subjects/staff in the
// tenant DB first, then imports fresh. It does NOT touch the central DB,
// SuperAdmin, or the School registry.
// ====================================================================

import fs from 'fs';
import mongoose from 'mongoose';

import { studentSchema } from '../models/studentInformationModels/studentModel.js';
import { staffSchema } from '../models/hrModels/hrModel.js';
import { classSchema, sectionSchema, subjectSchema } from '../models/academicModels/classModel.js';

const FILE = process.argv[2] || process.env.SMARTSCHOOL_SQL;
const URI = process.env.TENANT_MONGO_URI;
if (!FILE) throw new Error('Pass the SQL dump path as the first argument.');
if (!URI) throw new Error('TENANT_MONGO_URI env var is required.');

const sql = fs.readFileSync(FILE, 'utf8');

// ---- minimal, robust SQL INSERT parser (handles quotes/escapes/NULL) ----
function parseTuples(valuesStr) {
  const rows = [];
  let i = 0;
  const n = valuesStr.length;
  while (i < n) {
    while (i < n && valuesStr[i] !== '(') i++;
    if (i >= n) break;
    i++; // past '('
    const fields = [];
    let cur = '';
    let inStr = false;
    let closed = false;
    while (i < n) {
      const c = valuesStr[i];
      if (inStr) {
        if (c === '\\') { cur += valuesStr[i + 1] ?? ''; i += 2; continue; }
        if (c === "'") {
          if (valuesStr[i + 1] === "'") { cur += "'"; i += 2; continue; }
          inStr = false; i++; continue;
        }
        cur += c; i++; continue;
      }
      if (c === "'") { inStr = true; i++; continue; }
      if (c === ',') { fields.push(cur); cur = ''; i++; continue; }
      if (c === ')') { fields.push(cur); i++; closed = true; break; }
      cur += c; i++;
    }
    if (closed) rows.push(fields.map((f) => { const t = f.trim(); return t === 'NULL' ? null : t; }));
    while (i < n && valuesStr[i] !== '(' && valuesStr[i] !== ';') i++;
  }
  return rows;
}

// Return array of {colName: value} objects for a given table.
function readTable(table) {
  const re = new RegExp('INSERT INTO `' + table + '` \\(([^)]*)\\) VALUES\\s*([\\s\\S]*?);', 'g');
  const out = [];
  let m;
  while ((m = re.exec(sql))) {
    const cols = m[1].split(',').map((c) => c.trim().replace(/`/g, ''));
    for (const tuple of parseTuples(m[2])) {
      const row = {};
      cols.forEach((c, idx) => { row[c] = tuple[idx]; });
      out.push(row);
    }
  }
  return out;
}

const clean = (v) => (v === null || v === undefined || v === '' ? undefined : String(v).trim());
const toDate = (v) => { const s = clean(v); if (!s || s.startsWith('0000')) return undefined; const d = new Date(s); return isNaN(d) ? undefined : d; };

async function run() {
  const conn = await mongoose.createConnection(URI).asPromise();
  const Student = conn.model('Student', studentSchema);
  const Staff = conn.model('Staff', staffSchema);
  const Class = conn.model('Class', classSchema);
  const Section = conn.model('Section', sectionSchema);
  const Subject = conn.model('Subject', subjectSchema);

  console.log('Parsing SQL…');
  const classes = readTable('classes');
  const sections = readTable('sections');
  const subjects = readTable('subjects');
  const sessions = readTable('student_session');
  const students = readTable('students');
  const staff = readTable('staff');
  console.log(`Parsed: ${classes.length} classes, ${sections.length} sections, ${subjects.length} subjects, ${students.length} students, ${sessions.length} student_session rows, ${staff.length} staff`);

  const classById = new Map(classes.map((c) => [c.id, clean(c.class)]));
  const sectionById = new Map(sections.map((s) => [s.id, clean(s.section)]));
  // student_id → { class, section } (last session wins)
  const placement = new Map();
  for (const s of sessions) {
    placement.set(s.student_id, { class_name: classById.get(s.class_id), section: sectionById.get(s.section_id) });
  }

  console.log('Clearing existing tenant collections (students/classes/sections/subjects/staff)…');
  await Promise.all([
    Student.deleteMany({}), Class.deleteMany({}), Section.deleteMany({}), Subject.deleteMany({}), Staff.deleteMany({}),
  ]);

  await Class.insertMany([...classById.values()].filter(Boolean).map((class_name) => ({ class_name })), { ordered: false }).catch(() => {});
  // Sections are class-scoped in our model; Smart School lists them flat — import the distinct names.
  await Section.insertMany([...new Set([...sectionById.values()].filter(Boolean))].map((section_name) => ({ section_name })), { ordered: false }).catch(() => {});
  await Subject.insertMany(subjects.map((s) => ({ subject_name: clean(s.name), subject_code: clean(s.code) })).filter((s) => s.subject_name), { ordered: false }).catch(() => {});

  const studentDocs = students.map((r) => {
    const place = placement.get(r.id) || {};
    return {
      admission_no: clean(r.admission_no),
      roll_number: clean(r.roll_no),
      class_name: place.class_name,
      section: place.section,
      name: { first: clean(r.firstname) || 'Unnamed', middle: clean(r.middlename), last: clean(r.lastname) },
      gender: clean(r.gender) ? clean(r.gender).toLowerCase() : undefined,
      dob: toDate(r.dob),
      blood_group: clean(r.blood_group),
      religion: clean(r.religion),
      caste: clean(r.cast),
      mobile: clean(r.mobileno),
      email: clean(r.email) ? clean(r.email).toLowerCase() : undefined,
      admission_date: toDate(r.admission_date),
      current_address: clean(r.current_address),
      permanent_address: clean(r.permanent_address),
      height: clean(r.height),
      weight: clean(r.weight),
      father: { name: clean(r.father_name), phone: clean(r.father_phone), occupation: clean(r.father_occupation) },
      mother: { name: clean(r.mother_name), phone: clean(r.mother_phone), occupation: clean(r.mother_occupation) },
      guardian: {
        name: clean(r.guardian_name), relation: clean(r.guardian_relation), phone: clean(r.guardian_phone),
        email: clean(r.guardian_email), occupation: clean(r.guardian_occupation), address: clean(r.guardian_address),
      },
      bank: { account_no: clean(r.bank_account_no), name: clean(r.bank_name), ifsc: clean(r.ifsc_code) },
      national_id: clean(r.adhar_no),
      previous_school: clean(r.previous_school),
      note: clean(r.note),
      role: 'student',
      status: clean(r.is_active) === 'no' || clean(r.is_active) === '0' ? 'inactive' : 'active',
    };
  });

  // Insert unordered so a few dup-key rows (unique roll/class) don't abort the batch.
  let inserted = 0;
  const BATCH = 500;
  for (let i = 0; i < studentDocs.length; i += BATCH) {
    const res = await Student.insertMany(studentDocs.slice(i, i + BATCH), { ordered: false }).catch((e) => e.insertedDocs || []);
    inserted += Array.isArray(res) ? res.length : 0;
  }

  const staffDocs = staff.map((r) => ({
    employee_id: clean(r.employee_id),
    name: [clean(r.name), clean(r.surname)].filter(Boolean).join(' ') || 'Staff',
    email: clean(r.email) ? clean(r.email).toLowerCase() : undefined,
    phone: clean(r.contact_no),
    joining_date: toDate(r.date_of_joining),
    salary: clean(r.basic_salary) ? Number(r.basic_salary) : undefined,
    role: 'staff',
    status: clean(r.is_active) === '0' ? 'inactive' : 'active',
  })).filter((s) => s.name);
  const staffRes = await Staff.insertMany(staffDocs, { ordered: false }).catch((e) => e.insertedDocs || []);

  console.log('\n✅ Import complete');
  console.table({
    classes: { imported: classById.size },
    sections: { imported: new Set([...sectionById.values()].filter(Boolean)).size },
    subjects: { imported: subjects.length },
    students: { parsed: students.length, imported: inserted },
    staff: { imported: Array.isArray(staffRes) ? staffRes.length : staffDocs.length },
  });

  await conn.close();
  process.exit(0);
}

run().catch((err) => { console.error('❌ Import failed:', err.message); process.exit(1); });
