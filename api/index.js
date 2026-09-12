// Vercel serverless entry — the Express app is callable as (req, res).
// DB connection is ensured by a middleware inside the app (see index.js), so
// CORS headers and /health work even before the database env vars are set.
import app from '../index.js';

export default app;
