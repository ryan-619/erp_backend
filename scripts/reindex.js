// ====================================================================
// One-off migration: rebuild indexes whose SHAPE changed.
//
// MongoDB will not alter an index in place. When an index definition
// changes key shape, `autoIndex` tries to create the new one, hits
// IndexKeySpecsConflict against the old one, and logs a warning — the old
// (wrong) index stays. This script drops the outdated ones so they can be
// rebuilt correctly.
//
// What changed and why: unique keys now include `deleted_at`. Deletes in
// this app are soft, and without the timestamp in the key a deleted row
// keeps its roll number / email / mobile / receipt number reserved
// forever — so a school cannot re-admit a student on a freed roll number,
// and gets a 409 naming a record they can no longer see.
//
// Safe to run repeatedly: it only drops indexes it knows are outdated, and
// an already-dropped index is treated as done.
//
//   node scripts/reindex.js
// ====================================================================

import 'dotenv/config';
import mongoose from 'mongoose';

// collection → index names that are known-outdated
const OUTDATED = {
  students:    ['unique_roll_per_class', 'unique_email_per_class', 'unique_mobile_per_class'],
  collectfees: ['receipt_no_1'],
};

// A key is outdated if it does NOT already include deleted_at.
const isOutdated = (keyDoc) => !Object.prototype.hasOwnProperty.call(keyDoc || {}, 'deleted_at');

async function migrate(db, label) {
  console.log(`\n— ${label}`);
  for (const [collection, names] of Object.entries(OUTDATED)) {
    const exists = await db.listCollections({ name: collection }).toArray();
    if (exists.length === 0) { console.log(`  ${collection}: not present, skipped`); continue; }

    const indexes = await db.collection(collection).indexes();
    for (const name of names) {
      const found = indexes.find((i) => i.name === name);
      if (!found) { console.log(`  ${collection}.${name}: absent (already rebuilt)`); continue; }
      if (!isOutdated(found.key)) { console.log(`  ${collection}.${name}: already new shape`); continue; }
      await db.collection(collection).dropIndex(name);
      console.log(`  ${collection}.${name}: dropped — will rebuild on next write`);
    }
  }
}

const run = async () => {
  const centralUri = process.env.CENTRAL_MONGO_URI;
  const tenantUri  = process.env.TENANT_MONGO_URI;
  if (!centralUri) throw new Error('CENTRAL_MONGO_URI is not set');

  const central = await mongoose.createConnection(centralUri).asPromise();

  // Tenant databases are listed in the central School registry.
  const schools = await central.db.collection('schools').find({}).toArray();
  console.log(`Found ${schools.length} school(s) in the central registry.`);

  for (const school of schools) {
    const uri = school.mongo_uri || tenantUri;
    if (!uri) { console.log(`\n— ${school.name || school._id}: no mongo_uri, skipped`); continue; }
    const conn = await mongoose.createConnection(uri).asPromise();
    await migrate(conn.db, `${school.name || school.domain || school._id} (${conn.name})`);
    await conn.close();
  }

  await central.close();
  console.log('\n✅ Reindex migration complete. Indexes rebuild automatically on the next write.');
};

run()
  .then(() => process.exit(0))
  .catch((err) => { console.error('❌', err.message); process.exit(1); });
