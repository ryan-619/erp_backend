#!/usr/bin/env bash
# ====================================================================
# Import the Smart School SQL dataset into the LIVE Atlas tenant DB.
# Your DB password is typed here (hidden) and never leaves this terminal.
# It REPLACES students/classes/sections/subjects/staff in the tenant DB
# with the imported data (central DB / SuperAdmin / School registry untouched).
#
# Usage:  bash import-live.sh "/path/to/dump.sql"
#         (defaults to the Downloads dump if no path given)
# ====================================================================
set -euo pipefail
NODE=/usr/local/bin/node   # Homebrew node is broken on this machine; this one works
cd "$(dirname "$0")"       # erp_backend

SQL="${1:-/Users/madara/Downloads/u138354336_coms (1).sql}"
[ -f "$SQL" ] || { echo "SQL file not found: $SQL"; exit 1; }

echo "Import Smart School data into the LIVE Atlas database."
echo "Use your MongoDB Database User (the same 'erpapp'-style user that runs the app)."
echo
read -r    -p "MongoDB database username: " DBUSER_RAW
read -r -s -p "MongoDB password: " DBPASS
echo
ENCUSER=$("$NODE" -e 'process.stdout.write(encodeURIComponent(process.argv[1]))' "$DBUSER_RAW")
ENCPASS=$("$NODE" -e 'process.stdout.write(encodeURIComponent(process.argv[1]))' "$DBPASS")
HOST="cluster0.6xzwu2g.mongodb.net"
TENANT="mongodb+srv://${ENCUSER}:${ENCPASS}@${HOST}/demo_school_db?retryWrites=true&w=majority"

echo "→ Testing connection…"
TENANT_MONGO_URI="$TENANT" "$NODE" -e '
  import("mongoose").then(({default:m}) =>
    m.createConnection(process.env.TENANT_MONGO_URI,{serverSelectionTimeoutMS:8000}).asPromise()
      .then(c=>{console.log("  ✓ connected");return c.close();}).then(()=>process.exit(0))
      .catch(e=>{console.error("  ✗ "+e.message);process.exit(1);}));
' || { echo "Credentials/connection failed — nothing changed."; exit 1; }

echo "→ Importing (this REPLACES students/classes/sections/subjects/staff)…"
TENANT_MONGO_URI="$TENANT" "$NODE" scripts/import-smartschool.js "$SQL"

echo
echo "✅ Done. Open https://erpfrontend-amber.vercel.app — the app now shows the imported data."
echo "   (If your seeded staff@/student@ test logins vanished, re-run: npm run seed against the same URIs.)"
