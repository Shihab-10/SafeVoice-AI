import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import cookieParser from 'cookie-parser';
import { resolve } from 'node:path';
import { existsSync } from 'node:fs';
import { databaseFile } from './db.js';
import { requireAuth, requireRole } from './middleware/auth.js';
import authRoutes from './routes/auth.js';
import profileRoutes from './routes/profile.js';
import reportRoutes from './routes/reports.js';
import contactRoutes from './routes/contacts.js';
import journeyRoutes from './routes/journeys.js';
import activityRoutes from './routes/activity.js';
import notificationRoutes from './routes/notifications.js';
import emergencyRoutes from './routes/emergency.js';
import mapRoutes from './routes/map.js';
import adminRoutes from './routes/admin.js';
import guideRoutes from './routes/guide.js';
import invitationRoutes from './routes/invitations.js';

const app = express();
app.disable('x-powered-by');
if (process.env.NODE_ENV === 'production') app.set('trust proxy', 1);

app.use(helmet({
  crossOriginResourcePolicy: { policy: 'same-site' },
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      baseUri: ["'self'"],
      fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
      styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com', 'https://unpkg.com'],
      styleSrcAttr: ["'unsafe-inline'"],
      imgSrc: ["'self'", 'data:', 'blob:', 'https://tiles.openfreemap.org'],
      scriptSrc: ["'self'", 'https://unpkg.com'],
      connectSrc: ["'self'", 'https://tiles.openfreemap.org', 'https://unpkg.com'],
      workerSrc: ["'self'", 'blob:'],
      objectSrc: ["'none'"],
      frameAncestors: ["'self'"],
    },
  },
}));
const allowedOrigins = (process.env.CLIENT_ORIGIN || 'http://localhost:5173,http://127.0.0.1:5173,http://localhost:5174,http://127.0.0.1:5174,http://localhost:5175,http://127.0.0.1:5175')
  .split(',').map((origin) => origin.trim()).filter(Boolean);
// The deployed frontend and API share one origin. Keep optional extra trusted origins for local/admin tooling.
app.use((req, res, next) => cors({
  origin(origin, callback) {
    const sameOrigin = `${req.protocol}://${req.get('host')}`;
    if (!origin || allowedOrigins.includes(origin) || origin === sameOrigin) return callback(null, true);
    return callback(new Error('This origin is not allowed by SafeVoice API CORS policy.'));
  },
  methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  maxAge: 600,
  credentials: true,
})(req, res, next));
app.use(cookieParser());
app.use((req, res, next) => {
  if (['POST', 'PATCH', 'DELETE'].includes(req.method)) {
    const origin = req.get('origin');
    const sameOrigin = `${req.protocol}://${req.get('host')}`;
    if (origin && !allowedOrigins.includes(origin) && origin !== sameOrigin) return res.status(403).json({ success: false, error: { message: 'Request origin is not allowed.', code: 'ORIGIN_NOT_ALLOWED' } });
  }
  return next();
});
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: false, limit: '1mb' }));

const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 25, standardHeaders: 'draft-7', legacyHeaders: false,
  message: { success: false, error: { message: 'Too many sign-in attempts. Please wait a few minutes and try again.', code: 'AUTH_RATE_LIMIT' } } });
const guideLimiter = rateLimit({ windowMs: 60 * 1000, limit: 10, standardHeaders: 'draft-7', legacyHeaders: false,
  message: { success: false, error: { message: 'Please wait a moment before asking the Guide again.', code: 'GUIDE_RATE_LIMIT' } } });
const adminLimiter = rateLimit({ windowMs: 60 * 1000, limit: 120, standardHeaders: 'draft-7', legacyHeaders: false,
  message: { success: false, error: { message: 'Too many admin requests. Please wait and try again.', code: 'ADMIN_RATE_LIMIT' } } });
const reportLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 12, standardHeaders: 'draft-7', legacyHeaders: false,
  message: { success: false, error: { message: 'You have submitted several reports recently. Please wait before submitting another.', code: 'REPORT_RATE_LIMIT' } } });

app.get('/health', (_req, res) => res.json({ success: true, data: { status: 'ok', service: 'safevoice-api', database: existsSync(databaseFile) ? 'ready' : 'initializing', timestamp: new Date().toISOString() } }));
app.get('/api/health', (_req, res) => res.json({ success: true, data: { status: 'ok', service: 'safevoice-api', timestamp: new Date().toISOString() } }));

// Prevent shared proxies and browsers from caching private API responses.
app.use('/api', (_req, res, next) => { res.set('Cache-Control', 'private, no-store'); next(); });
app.use('/api/auth', authLimiter, authRoutes);
// The public risk map returns only coarse aggregate cells (>=3 distinct verified accounts),
// never report details or precise coordinates. Keep this read-only endpoint public.
const mapLimiter = rateLimit({ windowMs: 60 * 1000, limit: 60, standardHeaders: 'draft-7', legacyHeaders: false,
  message: { success: false, error: { message: 'Please wait before refreshing the community map again.', code: 'MAP_RATE_LIMIT' } } });
app.use('/api/map', mapLimiter, mapRoutes);
const invitationLimiter = rateLimit({ windowMs: 60_000, limit: 30, standardHeaders: 'draft-7', legacyHeaders: false });
app.use('/api/invitations', invitationLimiter, invitationRoutes);
app.use('/api', requireAuth, (req, res, next) => {
  if (req.user.must_change_password) return res.status(403).json({ success: false, error: { message: 'Change your temporary password before continuing.', code: 'PASSWORD_CHANGE_REQUIRED' } });
  return next();
});
app.use('/api/profile', profileRoutes);
app.use('/api/reports', reportLimiter, reportRoutes);
app.use('/api/contacts', contactRoutes);
app.use('/api/journeys', journeyRoutes);
app.use('/api/activity', activityRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/emergency', emergencyRoutes);
app.use('/api/guide', guideLimiter, guideRoutes);
app.use('/api/admin', adminLimiter, requireRole('admin', 'reviewer'), adminRoutes);

app.use('/api', (_req, res) => res.status(404).json({ success: false, error: { message: 'API endpoint not found.', code: 'API_NOT_FOUND' } }));

// Serve the built React app from this same Render service. API routes above always take priority.
const clientBuildDirectory = resolve(process.cwd(), 'dist');
const clientIndexFile = resolve(clientBuildDirectory, 'index.html');
if (existsSync(clientIndexFile)) {
  app.use(express.static(clientBuildDirectory, {
    index: false,
    maxAge: '1d',
    setHeaders(res, filePath) {
      if (filePath.endsWith('/index.html') || filePath === 'index.html') res.setHeader('Cache-Control', 'no-cache');
    },
  }));
  // React Router deep links must return index.html after API 404 handling.
  app.get('*', (_req, res) => res.sendFile(clientIndexFile));
}

app.use((error, _req, res, _next) => {
  const status = Number(error.status || error.statusCode) || 500;
  if (status >= 500) console.error('[SafeVoice API]', error);
  const message = status >= 500 ? 'Something went wrong on the server. Please try again.' : (error.message || 'Request could not be completed.');
  res.status(status).json({ success: false, error: { message, code: status >= 500 ? 'INTERNAL_ERROR' : 'REQUEST_ERROR' } });
});

export default app;
