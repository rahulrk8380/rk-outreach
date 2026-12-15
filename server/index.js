import express from 'express';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const envPath = path.resolve(process.cwd(), '.env');
if (
  process.env.REACHFLOW_FAST_TEST !== '1' &&
  fs.existsSync(envPath) &&
  typeof process.loadEnvFile === 'function'
) {
  try {
    process.loadEnvFile(envPath);
  } catch {}
}
import { Server as SocketIOServer } from 'socket.io';
import authRoutes from './routes/auth.js';
import leadsRoutes from './routes/leads.js';
import messagesRoutes from './routes/messages.js';
import settingsRoutes from './routes/settings.js';
import whatsappRoutes from './routes/whatsapp.js';
import linkedinCampaignsRoutes from './routes/linkedinCampaigns.js';
import { attachSocketIO, restoreSavedWhatsAppSessions } from './whatsappManager.js';
import { startScheduler } from './scheduler.js';
import './db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  const httpServer = http.createServer(app);

  const io = new SocketIOServer(httpServer, {
    cors: {
      origin: true,
      credentials: true,
    },
  });
  attachSocketIO(io);

  app.use(express.json({ limit: '12mb' }));
  app.use(express.urlencoded({ extended: true }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'RK OUTREACH', timestamp: new Date().toISOString() });
  });

  app.get(['/privacy', '/privacy.html'], (_req, res, next) => {
    const distPrivacy = path.join(DIST_DIR, 'privacy.html');
    const publicPrivacy = path.join(PUBLIC_DIR, 'privacy.html');
    const target = fs.existsSync(distPrivacy)
      ? distPrivacy
      : fs.existsSync(publicPrivacy)
        ? publicPrivacy
        : null;
    if (target) {
      return res.sendFile(target);
    }
    return next();
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/leads', leadsRoutes);
  app.use('/api/messages', messagesRoutes);
  app.use('/api/settings', settingsRoutes);
  app.use('/api/whatsapp', whatsappRoutes);
  app.use('/api/linkedin-campaigns', linkedinCampaignsRoutes);

  // Error handler for multer & JSON errors
  app.use((err, _req, res, _next) => {
    if (err) {
      return res.status(400).json({ error: err.message || 'Request failed' });
    }
  });

  if (fs.existsSync(DIST_DIR)) {
    app.use(express.static(DIST_DIR));
    const indexPath = path.join(DIST_DIR, 'index.html');
    app.use((req, res, next) => {
      if (req.method === 'GET' && !req.path.startsWith('/api/') && fs.existsSync(indexPath)) {
        return res.sendFile(indexPath);
      }
      return next();
    });
  }

  return { app, httpServer, io };
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectRun) {
  const port = Number(process.env.PORT || 3000);
  const { httpServer } = createApp();
  httpServer.listen(port, () => {
    console.log(`RK OUTREACH server running on http://localhost:${port}`);
    restoreSavedWhatsAppSessions().catch(() => {});
    startScheduler();
  });
}
