import { getCentralDB } from '../config/centralDB.js';
import { schoolSchema } from '../models/centralModels.js';
import { getTenantDB } from '../config/tenantDB.js';

export const tenantResolver = async (req, res, next) => {
  try {
    const host = req.get('host')?.split(':')[0];
    const centralDB = getCentralDB();

    let School;
    try { School = centralDB.model('School'); }
    catch { School = centralDB.model('School', schoolSchema); }

    const domain = (host === 'localhost' || host === '127.0.0.1')
      ? (process.env.DEFAULT_SCHOOL_DOMAIN || 'localhost')
      : host;

    // Resolve by the request host first. For a single-school deployment the
    // public host (e.g. a Vercel domain) won't match a seeded domain, so fall
    // back to DEFAULT_SCHOOL_DOMAIN when set — one school, any host.
    let school = await School.findOne({ domain, status: 'active' });
    if (!school && process.env.DEFAULT_SCHOOL_DOMAIN) {
      school = await School.findOne({ domain: process.env.DEFAULT_SCHOOL_DOMAIN, status: 'active' });
    }
    // Single-school deployment convenience: if nothing matched the host or the
    // default domain but exactly one active school exists, use it. Makes a
    // one-school Vercel deploy work regardless of which domain was seeded.
    if (!school) {
      const activeCount = await School.countDocuments({ status: 'active' });
      if (activeCount === 1) school = await School.findOne({ status: 'active' });
    }

    if (!school) {
      return res.status(404).json({
        success: false,
        message: `No active school found for domain: ${domain}`
      });
    }

    const tenantDB = await getTenantDB(school._id.toString(), school.mongo_uri);

    req.tenant = {
      id:          school._id.toString(),
      school_name: school.school_name,
      domain:      school.domain,
      mongo_uri:   school.mongo_uri,
      db:          tenantDB,
    };

    next();
  } catch (error) {
    console.error('[tenantResolver] Error:', error.message);
    res.status(500).json({ success: false, message: 'Internal server error' });
  }
};