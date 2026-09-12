// ====================================================================
// Fees — Search Due Fees
//
// Reports, per student, what the fee structure says they owe, what they
// have paid, what has been discounted, and the balance.
//
// Two things this controller has to get right, and used to get wrong:
//
//   1. THE JOIN. Students carry `class_name` (a String — see
//      studentModel.js); FeesMaster carries `class_id` (an ObjectId ref
//      to Class). The old code filtered fees masters by
//      `student.class_id`, a field that does not exist on Student, so the
//      filter collapsed to `{}` and every student was charged the sum of
//      EVERY class's fee structure. We now resolve Class once and join on
//      the class name, accepting a `class_name` on FeesMaster too.
//
//   2. QUERY COUNT. The old code ran two queries per student. With ~700
//      students that is ~1,400 round-trips per request, which does not
//      survive a serverless invocation. Everything below is bulk-loaded
//      and grouped in memory: a fixed handful of queries regardless of
//      roll size.
// ====================================================================

import { studentSchema } from '../../models/studentInformationModels/studentModel.js';
import { classSchema } from '../../models/academicModels/classModel.js';
import {
  feesMasterSchema,
  collectFeesSchema,
  feesDiscountSchema,
} from '../../models/paymentModels/feesModel.js';

// Reuse an already-compiled model on this tenant connection, else compile it.
const model = (db, name, schema) => {
  try { return db.model(name); } catch { return db.model(name, schema); }
};

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

export const searchDueFees = async (req, res) => {
  try {
    const db = req.tenant.db;
    const Student     = model(db, 'Student',      studentSchema);
    const Class       = model(db, 'Class',        classSchema);
    const FeesMaster  = model(db, 'FeesMaster',   feesMasterSchema);
    const CollectFees = model(db, 'CollectFees',  collectFeesSchema);
    const Discount    = model(db, 'FeesDiscount', feesDiscountSchema);

    const { section, session } = req.query;
    const page  = Math.max(1, parseInt(req.query.page) || 1);
    const limit = Math.min(100, parseInt(req.query.limit) || 25);

    // `class_name` is the field students actually carry; `class_id` is
    // accepted so older callers keep working — it is resolved to a name.
    let className = req.query.class_name || null;
    if (!className && req.query.class_id) {
      const cls = await Class.findById(req.query.class_id).lean().catch(() => null);
      className = cls?.class_name || null;
    }

    const studentFilter = { status: 'active', deleted_at: null };
    if (className) studentFilter.class_name = className;
    if (section)   studentFilter.section    = section;

    // A student (or parent) asking for dues gets their own balance, not the
    // whole school's. The student portal used to fetch every student's dues
    // and filter them in the browser — the data still left the server.
    if (req.user?.role === 'student' || req.user?.role === 'parent') {
      studentFilter._id = req.user.id;
      delete studentFilter.class_name;
      delete studentFilter.section;
    }

    const students = await Student.find(studentFilter)
      .select('name roll_number class_name section')
      .lean();

    if (students.length === 0) {
      return res.json({
        success: true,
        data: [],
        summary: { students_with_dues: 0, total_due: 0, total_billed: 0, total_paid: 0 },
        pagination: { total: 0, page, limit, totalPages: 0, hasNextPage: false, hasPrevPage: false },
      });
    }

    // --- Fee structure, totalled per class name -----------------------
    // `deleted_at: null` matches both null and missing, so it keeps
    // soft-deleted fee structures out of the bill — without it, deleting a
    // fee master leaves every student still owing it.
    const masterFilter = { deleted_at: null };
    if (session) masterFilter.session = session;
    const [masters, classes] = await Promise.all([
      FeesMaster.find(masterFilter).select('class_id class_name amount').lean(),
      Class.find({ deleted_at: null }).select('class_name').lean(),
    ]);

    const classNameById = new Map(classes.map((c) => [String(c._id), c.class_name]));
    const billedByClass = new Map();
    for (const m of masters) {
      // A master may name its class directly, or point at a Class document.
      const name = m.class_name || classNameById.get(String(m.class_id));
      if (!name) continue; // unassigned structure — belongs to no class, so bill nobody
      billedByClass.set(name, num(billedByClass.get(name)) + num(m.amount));
    }

    // --- Payments and discounts, totalled per student -----------------
    const ids = students.map((s) => s._id);
    const [paidRows, discountRows] = await Promise.all([
      CollectFees.aggregate([
        { $match: { student_id: { $in: ids }, deleted_at: null } },
        { $group: { _id: '$student_id', paid: { $sum: '$amount' } } },
      ]),
      Discount.aggregate([
        { $match: { student_id: { $in: ids }, deleted_at: null } },
        { $group: { _id: '$student_id', flat: { $sum: '$discount_amount' }, percent: { $sum: '$discount_percent' } } },
      ]),
    ]);
    const paidById     = new Map(paidRows.map((r) => [String(r._id), num(r.paid)]));
    const discountById = new Map(discountRows.map((r) => [String(r._id), r]));

    const rows = [];
    let totalDue = 0, totalBilled = 0, totalPaid = 0;

    for (const s of students) {
      const billed = num(billedByClass.get(s.class_name));
      const paid   = num(paidById.get(String(s._id)));

      const d = discountById.get(String(s._id));
      // A percentage discount is taken off what was billed; a flat amount
      // is taken off as-is. Never let a discount exceed the bill.
      const discount = Math.min(
        billed,
        num(d?.flat) + (billed * Math.min(100, num(d?.percent))) / 100,
      );

      const due = Math.round((billed - discount - paid) * 100) / 100;

      totalBilled += billed;
      totalPaid   += paid;
      if (due <= 0) continue;
      totalDue += due;

      rows.push({
        student_id:      s._id,
        name:            s.name,          // { first, middle, last } — the UI formats it
        roll_number:     s.roll_number,
        class_name:      s.class_name,
        section:         s.section,
        total_fees:      billed,
        paid_amount:     paid,
        discount_amount: Math.round(discount * 100) / 100,
        due_amount:      due,
      });
    }

    // Biggest balances first — that is the order a fees clerk works in.
    rows.sort((a, b) => b.due_amount - a.due_amount);

    const total      = rows.length;
    const totalPages = Math.ceil(total / limit);

    res.json({
      success: true,
      data: rows.slice((page - 1) * limit, page * limit),
      summary: {
        students_with_dues: total,
        total_due:    Math.round(totalDue * 100) / 100,
        total_billed: Math.round(totalBilled * 100) / 100,
        total_paid:   Math.round(totalPaid * 100) / 100,
      },
      pagination: { total, page, limit, totalPages, hasNextPage: page < totalPages, hasPrevPage: page > 1 },
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};
