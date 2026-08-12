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

    const school = await School.findOne({ domain, status: 'active' });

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