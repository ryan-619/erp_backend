import jwt from 'jsonwebtoken';

const JWT_SECRET = process.env.JWT_SECRET;

export const authMiddleware = (req, res, next) => {
  try {
    // Fail per-request (not at import) if the secret is missing, so a
    // mis-set env var doesn't crash the whole serverless cold start (incl.
    // /health + CORS). Behaviour is unchanged when the secret IS present.
    if (!JWT_SECRET) {
      return res.status(503).json({ success: false, message: 'Auth not configured' });
    }
    let token = null;

    const authHeader = req.headers['authorization'] || req.headers['Authorization'];

    if (authHeader && authHeader.startsWith('Bearer ')) {
      token = authHeader.substring(7).trim();
    }
    if (!token) {
      token = req.cookies?.token
        || req.cookies?.adminToken
        || req.cookies?.staffToken
        || req.cookies?.studentToken
        || req.cookies?.parentToken;
    }
    if (!token || token === 'undefined' || token === 'null') {
      return res.status(401).json({
        success: false,
        message: 'Unauthorized — No token provided'
      });
    }

    const decoded = jwt.verify(token, JWT_SECRET);
    req.user = decoded;
    next();

  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return res.status(401).json({ success: false, message: 'Token expired — Please login again' });
    }
    if (err.name === 'JsonWebTokenError') {
      return res.status(401).json({ success: false, message: 'Invalid token' });
    }
    return res.status(401).json({ success: false, message: 'Authentication failed' });
  }
};

export const superAdminOnly = (req, res, next) => {
  if (!req.user || req.user.role !== 'superadmin') {
    return res.status(403).json({
      success: false,
      message: 'Access denied — Superadmin only'
    });
  }
  next();
};

export const adminOrHigher = (req, res, next) => {
  if (!req.user || !['admin', 'superadmin'].includes(req.user.role)) {
    return res.status(403).json({
      success: false,
      message: 'Access denied — Admin or higher required'
    });
  }
  next();
};

// Method-aware role guard: read requests (GET/HEAD/OPTIONS) pass for any
// authenticated user, but mutations (POST/PUT/PATCH/DELETE) require one of
// the allowed roles. Lets us keep lists broadly readable while locking down
// who can change data — without a separate middleware per HTTP verb.
const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
export const writeGuard = (allowedRoles = []) => (req, res, next) => {
  if (READ_METHODS.has(req.method)) return next();
  if (req.user && allowedRoles.includes(req.user.role)) return next();
  return res.status(403).json({
    success: false,
    message: `Access denied — this action requires one of: ${allowedRoles.join(', ')}`,
  });
};

// Enforce a role for ALL methods (reads included).
export const requireRole = (...allowedRoles) => (req, res, next) => {
  if (req.user && allowedRoles.includes(req.user.role)) return next();
  return res.status(403).json({
    success: false,
    message: `Access denied — requires role: ${allowedRoles.join(', ')}`,
  });
};
// Scope a student's (or parent's) reads to their own record.
//
// The student directory is a list of children's names, addresses, guardian
// phone numbers and fee balances. Staff need the whole list; a student
// needs exactly one row — their own. Before this, any signed-in student
// could GET /api/students and read the lot, and the student portal was
// fetching every student's fee dues and filtering in the browser.
//
// Reads are narrowed rather than refused, so the portal keeps working.
// Writes are already blocked for students by writeGuard.
export const scopeToOwnRecord = (req, res, next) => {
  if (req.user?.role !== 'student' && req.user?.role !== 'parent') return next();
  if (!READ_METHODS.has(req.method)) return next();

  // List reads: hand crudFactory a mandatory filter. (Express 5 exposes
  // `req.query` as a getter only, so it cannot be reassigned here.)
  req.scopeFilter = { ...(req.scopeFilter || {}), _id: req.user.id };

  // Detail reads: refuse anything that is not their own record outright,
  // so the id in the URL cannot be swapped for a classmate's.
  if (req.params?.id && String(req.params.id) !== String(req.user.id)) {
    return res.status(403).json({
      success: false,
      message: 'Access denied — you can only view your own record',
    });
  }
  next();
};
