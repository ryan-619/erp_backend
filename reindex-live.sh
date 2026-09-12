#!/usr/bin/env bash
# ====================================================================
# Rebuild changed indexes on the LIVE Atlas databases.
# Your DB password is typed here (hidden) and never leaves this terminal.
#
# WHY THIS IS NEEDED ONCE
# Unique keys now include `deleted_at` so a soft-deleted record stops
# reserving its roll number / email / mobile / receipt number. MongoDB
# cannot alter an index in place, so the old ones must be dropped; they
# rebuild automatically on the next write.
#
# Until you run this, the live database keeps the OLD behaviour: removing
# a student and re-admitting anyone on that roll number fails with a 409.
# Nothing else is affected, so there is no rush — but run it before the
# next admission cycle.
#
# Safe to run repeatedly. It only drops indexes it knows are outdated.
#
# Usage:  bash reindex-live.sh
# ====================================================================
set -euo pipefail
NODE=/usr/local/bin/node   # Homebrew node is broken on this machine; this one works
cd "$(dirname "$0")"       # erp_backend

echo "Rebuild changed indexes on the LIVE Atlas database."
echo "Use your MongoDB Database User (the same one that runs the app)."
echo
read -r    -p "MongoDB database username: " DBUSER_RAW
read -r -s -p "MongoDB password: " DBPASS
echo
ENCUSER=$("$NODE" -e 'process.stdout.write(encodeURIComponent(process.argv[1]))' "$DBUSER_RAW")
ENCPASS=$("$NODE" -e 'process.stdout.write(encodeURIComponent(process.argv[1]))' "$DBPASS")
HOST="cluster0.6xzwu2g.mongodb.net"
CENTRAL="mongodb+srv://${ENCUSER}:${ENCPASS}@${HOST}/school_central_db?retryWrites=true&w=majority"
TENANT="mongodb+srv://${ENCUSER}:${ENCPASS}@${HOST}/demo_school_db?retryWrites=true&w=majority"

echo "→ Testing connection…"
CENTRAL_MONGO_URI="$CENTRAL" "$NODE" -e '
  import("mongoose").then(({default:m}) =>
    m.createConnection(process.env.CENTRAL_MONGO_URI,{serverSelectionTimeoutMS:8000}).asPromise()
      .then(c=>{console.log("  ✓ connected");return c.close();}).then(()=>process.exit(0))
      .catch(e=>{console.error("  ✗ "+e.message);process.exit(1);}));
' || { echo "Credentials/connection failed — nothing changed."; exit 1; }

echo "→ Dropping outdated indexes…"
CENTRAL_MONGO_URI="$CENTRAL" TENANT_MONGO_URI="$TENANT" "$NODE" scripts/reindex.js

echo
echo "Done. The new indexes build on the next write to each collection."
