import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import compression from 'compression';
import { rateLimit } from 'express-rate-limit';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import { config } from './config.js';
import { protect, withWorkspace } from './middleware/auth.js';
import { errorHandler } from './middleware/error.js';
import { UPLOAD_DIR } from './middleware/upload.js';
import authRoutes from './routes/auth.js';
import userRoutes from './routes/users.js';
import workspaceRoutes from './routes/workspaces.js';
import projectRoutes from './routes/projects.js';
import issueRoutes from './routes/issues.js';
import sprintRoutes from './routes/sprints.js';
import commentRoutes from './routes/comments.js';
import requestRoutes from './routes/requests.js';
import approvalRoutes from './routes/approvals.js';
import deploymentRoutes from './routes/deployments.js';
import notificationRoutes from './routes/notifications.js';
import activityRoutes from './routes/activity.js';
import dashboardRoutes from './routes/dashboard.js';
import searchRoutes from './routes/search.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' }, contentSecurityPolicy: false }));
  app.use(cors({ origin: config.clientUrls, credentials: true }));
  // gzip JSON + static assets (skips socket.io, which handles its own framing).
  app.use(compression({ threshold: 1024 }));
  app.use(express.json({ limit: '1mb' }));
  if (config.nodeEnv !== 'test') app.use(morgan(config.nodeEnv === 'production' ? 'combined' : 'dev'));

  app.use('/uploads', express.static(UPLOAD_DIR, { maxAge: '7d', setHeaders: (res) => res.set('Content-Disposition', 'attachment') }));

  app.get('/api/health', (_req, res) =>
    res.json({ status: 'ok', db: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected', time: new Date().toISOString() })
  );

  // Brute-force protection for credential endpoints (per IP).
  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: config.nodeEnv === 'production' ? 30 : 1000,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { message: 'Too many attempts, please try again in a few minutes' },
  });
  app.use(['/api/auth/login', '/api/auth/register', '/api/auth/forgot-password', '/api/auth/reset-password'], authLimiter);
  app.use('/api/auth', authRoutes);
  app.use('/api/users', protect, userRoutes);
  app.use('/api/workspaces', protect, workspaceRoutes);

  const scoped = [protect, withWorkspace];
  app.use('/api/projects', scoped, projectRoutes);
  app.use('/api/issues', scoped, issueRoutes);
  app.use('/api/sprints', scoped, sprintRoutes);
  app.use('/api/comments', scoped, commentRoutes);
  app.use('/api/requests', scoped, requestRoutes);
  app.use('/api/approvals', scoped, approvalRoutes);
  app.use('/api/deployments', scoped, deploymentRoutes);
  app.use('/api/notifications', scoped, notificationRoutes);
  app.use('/api/activity', scoped, activityRoutes);
  app.use('/api/dashboard', scoped, dashboardRoutes);
  app.use('/api/search', scoped, searchRoutes);

  app.use('/api', (_req, res) => res.status(404).json({ message: 'Endpoint not found' }));

  // Optional: serve the built frontend from the same origin (single-host deployment).
  const clientDist = path.join(__dirname, '..', '..', 'client', 'dist');
  if (fs.existsSync(clientDist)) {
    // Hashed build assets never change -> cache for a year; index.html must always revalidate.
    app.use('/assets', express.static(path.join(clientDist, 'assets'), { immutable: true, maxAge: '1y' }));
    app.use(express.static(clientDist, { maxAge: 0, setHeaders: (res) => res.set('Cache-Control', 'no-cache') }));
    app.get('/{*splat}', (_req, res) => res.set('Cache-Control', 'no-cache').sendFile(path.join(clientDist, 'index.html')));
  }

  app.use(errorHandler);
  return app;
}
