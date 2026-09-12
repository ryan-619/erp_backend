import mongoose from 'mongoose';

// Serverless-safe central DB connection.
//
// On a long-running server this connects once at boot. On Vercel (serverless)
// each invocation may reuse a warm module scope, so we cache the connection
// (and the in-flight connect promise) globally to avoid opening a new pool on
// every request — which would exhaust the Atlas connection limit.
let centralConnection = null;
let connectingPromise = null;

export const connectCentralDB = async () => {
  if (!process.env.CENTRAL_MONGO_URI) {
    throw new Error('CENTRAL_MONGO_URI is not set');
  }
  if (centralConnection && centralConnection.readyState === 1) {
    return centralConnection;
  }
  if (connectingPromise) return connectingPromise;

  connectingPromise = mongoose
    .createConnection(process.env.CENTRAL_MONGO_URI, { maxPoolSize: 10, serverSelectionTimeoutMS: 8000 })
    .asPromise()
    .then((conn) => {
      centralConnection = conn;
      connectingPromise = null;
      console.log('Central MongoDB Connected');
      return conn;
    })
    .catch((err) => {
      connectingPromise = null;
      console.error('Central MongoDB Connection Failed:', err.message);
      throw err;
    });

  return connectingPromise;
};

export const getCentralDB = () => {
  if (!centralConnection) throw new Error('Central DB not initialized');
  return centralConnection;
};
