#!/usr/bin/env bash
# ====================================================================
# One-shot: take the School ERP fully live on Vercel.
#
# Your MongoDB password is typed here at runtime (hidden) and only ever
# lives in this shell — it is NOT stored in this file, in history, or sent
# anywhere except your own Vercel project + your Atlas cluster.
#
# Run:  bash go-live.sh
# ====================================================================
set -euo pipefail

# The Homebrew `node` on this machine is currently broken (missing
# libsimdjson.26). We use the working Node at /usr/local/bin/node instead.
NODE=/usr/local/bin/node
VC_JS=/opt/homebrew/lib/node_modules/vercel/dist/vc.js
vc() { "$NODE" "$VC_JS" "$@"; }

cd "$(dirname "$0")"   # erp_backend

echo "This configures MongoDB on Vercel, seeds the DB, and redeploys the backend."
echo "Use a MongoDB *Database User* (Atlas → Database Access), NOT your Atlas login."
echo
read -r    -p "MongoDB database username: " DBUSER_RAW
read -r -s -p "MongoDB password: " DBPASS
echo
[ -n "$DBUSER_RAW" ] || { echo "No username entered — aborting."; exit 1; }
[ -n "$DBPASS" ]     || { echo "No password entered — aborting."; exit 1; }

# URL-encode username AND password so ANY special characters work in the URI.
ENCUSER=$("$NODE" -e 'process.stdout.write(encodeURIComponent(process.argv[1]))' "$DBUSER_RAW")
ENCPASS=$("$NODE" -e 'process.stdout.write(encodeURIComponent(process.argv[1]))' "$DBPASS")
HOST="cluster0.6xzwu2g.mongodb.net"
CENTRAL="mongodb+srv://${ENCUSER}:${ENCPASS}@${HOST}/school_central_db?retryWrites=true&w=majority"
TENANT="mongodb+srv://${ENCUSER}:${ENCPASS}@${HOST}/demo_school_db?retryWrites=true&w=majority"

echo
echo "→ 0/3  Testing the database connection…"
CENTRAL_MONGO_URI="$CENTRAL" "$NODE" -e '
  import("mongoose").then(({default:m}) =>
    m.createConnection(process.env.CENTRAL_MONGO_URI, { serverSelectionTimeoutMS: 8000 }).asPromise()
      .then(c => { console.log("   ✓ connected & authenticated"); return c.close(); })
      .then(() => process.exit(0))
      .catch(e => { console.error("   ✗ " + e.message); process.exit(1); }));
' || {
  echo
  echo "Credentials rejected by Atlas — nothing was changed. Fix the Database User"
  echo "in Atlas (Database Access), then run this script again."
  exit 1
}

echo
echo "→ 1/3  Setting Vercel environment variables (Production)…"
printf '%s' "$CENTRAL" | vc env add CENTRAL_MONGO_URI production --force >/dev/null
printf '%s' "$TENANT"  | vc env add TENANT_MONGO_URI  production --force >/dev/null
echo "   ✓ CENTRAL_MONGO_URI and TENANT_MONGO_URI set"

echo
echo "→ 2/3  Seeding the database (school + login accounts + demo data)…"
CENTRAL_MONGO_URI="$CENTRAL" \
TENANT_MONGO_URI="$TENANT" \
DEFAULT_SCHOOL_DOMAIN="erpbackend-phi.vercel.app" \
BCRYPT_ROUNDS=10 \
"$NODE" scripts/seed.js

echo
echo "→ 3/3  Redeploying the backend so the env vars take effect…"
vc --prod --yes

echo
echo "======================================================================"
echo "✅ Live.  Open:  https://erpfrontend-amber.vercel.app"
echo "   Super Admin : superadmin@school.test / Admin@123"
echo "   Admin       : admin@school.test      / Admin@123"
echo "   (Change these passwords right after logging in.)"
echo "======================================================================"
