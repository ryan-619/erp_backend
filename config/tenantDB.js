import mongoose from 'mongoose';

const tenantConnections = new Map();
const MAX_TENANTS = 25; // bound per warm serverless container

const isProd = process.env.NODE_ENV === 'production';

export const getTenantDB = async (tenantId, mongoUri) => {
  const existing = tenantConnections.get(tenantId);
  if (existing) {
    // A cached entry may be a live connection or an in-flight connect promise.
    if (typeof existing.then === 'function') return existing; // promise → await it
    if (existing.readyState === 1) return existing;           // healthy → reuse
    tenantConnections.delete(tenantId);                       // dead → drop & recreate
  }

  // Bound the map so a warm container can't accumulate a pool per tenant forever.
  if (tenantConnections.size >= MAX_TENANTS) {
    const oldestKey = tenantConnections.keys().next().value;
    const oldest = tenantConnections.get(oldestKey);
    tenantConnections.delete(oldestKey);
    try { if (oldest && oldest.close) await oldest.close(); } catch { /* ignore */ }
  }

  // Cache the in-flight promise so concurrent first-hits don't open duplicate pools.
  const connectPromise = mongoose
    .createConnection(mongoUri, {
      maxPoolSize: 5,
      serverSelectionTimeoutMS: 8000, // fail fast instead of hanging ~30s on a bad URI
      socketTimeoutMS: 45000,
      autoIndex: true,                // build indexes (incl. newly-added ones) automatically
    })
    .asPromise()
    .then((conn) => {
      tenantConnections.set(tenantId, conn); // replace promise with the live connection
      conn.on('error', (e) => console.error('[tenantDB] connection error', tenantId, e.message));
      conn.on('disconnected', () => tenantConnections.delete(tenantId)); // self-heal stale entries
      if (!isProd) console.log(`Tenant DB connected: ${tenantId}`);
      return conn;
    })
    .catch((err) => {
      tenantConnections.delete(tenantId);
      throw err;
    });

  tenantConnections.set(tenantId, connectPromise);
  return connectPromise;
};

export const closeTenantConnections = async () => {
  for (const [id, conn] of tenantConnections) {
    try { if (conn && conn.close) await conn.close(); } catch { /* ignore */ }
    if (!isProd) console.log(`Closed tenant DB: ${id}`);
  }
  tenantConnections.clear();
};
