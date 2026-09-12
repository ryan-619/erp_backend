// ====================================================================
// Bulk student import (CSV)
//
// POST /api/student/import   (multipart)
//   file:        the CSV (standard student-import format, 40+ columns)
//   class_name:  target class for all rows   (required — the CSV has no class column)
//   section:     target section for all rows (optional)
//
// Parses the CSV, maps each row to the Student model, inserts row-by-row so
// one bad row never aborts the batch, and returns a per-row result report.
// ====================================================================

import Papa from 'papaparse';
import { studentSchema } from '../../models/studentInformationModels/studentModel.js';

const getModel = (db) => {
  try { return db.model('Student'); } catch { return db.model('Student', studentSchema); }
};

const clean = (v) => {
  if (v === undefined || v === null) return undefined;
  const s = String(v).trim();
  return s === '' ? undefined : s;
};
const toDate = (v) => {
  const s = clean(v);
  if (!s) return undefined;
  const d = new Date(s);
  return isNaN(d.getTime()) ? undefined : d;
};

// Map one CSV row (keyed by header) to a Student document.
const rowToStudent = (row, class_name, section) => {
  const g = (k) => clean(row[k]);
  const doc = {
    admission_no: g('admission_no'),
    roll_number:  g('roll_no'),
    class_name,
    section: section || undefined,
    name: { first: g('first_name'), middle: g('middlename'), last: g('last_name') },
    gender:         g('gender') ? g('gender').toLowerCase() : undefined,
    dob:            toDate(row['date_of_birth']),
    category:       g('category'),
    religion:       g('religion'),
    caste:          g('caste'),
    mobile:         g('mobile_no'),
    email:          g('email'),
    admission_date: toDate(row['admission_date']),
    blood_group:    g('blood_group'),
    house:          g('student_house'),
    height:         g('height'),
    weight:         g('weight'),
    measurement_date: toDate(row['measurement_date']),
    father: { name: g('father_name'), phone: g('father_phone'), occupation: g('father_occupation') },
    mother: { name: g('mother_name'), phone: g('mother_phone'), occupation: g('mother_occupation') },
    guardian: {
      name:       g('guardian_name'),
      relation:   g('guardian_relation'),
      phone:      g('guardian_phone'),
      email:      g('guardian_email'),
      occupation: g('guardian_occupation'),
      address:    g('guardian_address'),
    },
    current_address:   g('current_address'),
    permanent_address: g('permanent_address'),
    bank: { account_no: g('bank_account_no'), name: g('bank_name'), ifsc: g('ifsc_code') },
    national_id:     g('national_identification_no'),
    local_id:        g('local_identification_no'),
    rte:             g('rte'),
    previous_school: g('previous_school'),
    note:            g('note'),
    role: 'student',
    status: 'active',
  };
  return doc;
};

export const importStudents = async (req, res) => {
  try {
    if (!req.file || !req.file.buffer) {
      return res.status(400).json({ success: false, message: 'A CSV file is required (field name "file").' });
    }
    const class_name = clean(req.body.class_name);
    if (!class_name) {
      return res.status(400).json({ success: false, message: 'class_name is required — choose the class to import into.' });
    }
    const section = clean(req.body.section);

    const csv = req.file.buffer.toString('utf8');
    const parsed = Papa.parse(csv, { header: true, skipEmptyLines: 'greedy', transformHeader: (h) => h.trim() });

    const rows = (parsed.data || []).filter((r) => Object.values(r).some((v) => clean(v)));
    if (!rows.length) {
      return res.status(400).json({ success: false, message: 'No data rows found in the file.' });
    }
    if (rows.length > 1000) {
      return res.status(413).json({ success: false, message: 'Too many rows (max 1000 per import).' });
    }

    const Student = getModel(req.tenant.db);
    const errors = [];
    let created = 0;

    for (let i = 0; i < rows.length; i++) {
      const line = i + 2; // +1 header, +1 to 1-index
      try {
        const doc = rowToStudent(rows[i], class_name, section);
        if (!doc.name.first) { errors.push({ row: line, message: 'first_name is required' }); continue; }
        await Student.create(doc);
        created += 1;
      } catch (err) {
        let message = err.message;
        if (err.code === 11000) {
          const f = Object.keys(err.keyValue || {}).join(', ');
          message = `Duplicate ${f} in ${class_name}`;
        } else if (err.name === 'ValidationError') {
          message = Object.values(err.errors).map((e) => e.message).join(', ');
        }
        errors.push({ row: line, admission_no: clean(rows[i].admission_no), message });
      }
    }

    res.status(errors.length && !created ? 422 : 200).json({
      success: true,
      message: `Imported ${created} of ${rows.length} students into ${class_name}${section ? ' · ' + section : ''}.`,
      data: { total: rows.length, created, failed: errors.length, errors },
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};
