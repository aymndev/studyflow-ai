import express from 'express';
import helmet from 'helmet';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { config, aiEnabled } from './config.js';
import { db } from './db.js';
import { loadUser, requireAuth, requireAdmin, HttpError } from './http.js';
import { startWorker } from './services/jobs.js';
import auth from './routes/auth.js';
import academics from './routes/academics.js';
import documents from './routes/documents.js';
import ai from './routes/ai.js';
import quiz from './routes/quiz.js';
import flashcards from './routes/flashcards.js';
import revision from './routes/revision.js';
import study from './routes/study.js';
import admin from './routes/admin.js';
import { allPlans } from './services/plans.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', config.trustProxy);
  app.disable('x-powered-by');
  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:', 'blob:', 'https://i.ytimg.com'],
        fontSrc: ["'self'", 'data:'],
        connectSrc: ["'self'"],
        frameSrc: ['https://www.youtube-nocookie.com', 'https://www.youtube.com', 'https://player.vimeo.com'],
        mediaSrc: ["'self'", 'https:', 'blob:'],
        workerSrc: ["'self'", 'blob:'],
        upgradeInsecureRequests: config.appUrl.startsWith('https') ? [] : null,
      },
    },
    strictTransportSecurity: config.appUrl.startsWith('https'),
    crossOriginEmbedderPolicy: false,
  }));
  // Do not compress server-sent events: they must flush token by token.
  app.use(compression({ filter: (req, res) => !String(res.getHeader('Content-Type') || '').includes('text/event-stream') && compression.filter(req, res) }));
  app.use(express.json({ limit: '2mb' }));
  app.use(cookieParser());
  app.use(loadUser);

  app.get('/api/health', (_req, res) => {
    db.prepare('SELECT 1').get();
    res.json({ ok: true, ai: aiEnabled(), time: new Date().toISOString() });
  });
  app.get('/api/plans', (_req, res) => res.json({ plans: allPlans(), payments: 'not_configured' }));
  app.use('/api/auth', auth);
  app.use('/api', requireAuth, academics);
  app.use('/api/documents', requireAuth, documents);
  app.use('/api/ai', requireAuth, ai);
  app.use('/api/quizzes', requireAuth, quiz);
  app.use('/api/flashcards', requireAuth, flashcards);
  app.use('/api/revision', requireAuth, revision);
  app.use('/api/study', requireAuth, study);
  app.use('/api/admin', requireAuth, requireAdmin, admin);
  app.use('/api', (_req, _res, next) => next(new HttpError(404, 'Unknown API route', 'not_found')));

  // Web app (built by Vite). SPA fallback for client-side routes.
  const dist = path.join(config.root, 'web', 'dist');
  if (fs.existsSync(dist)) {
    app.use(express.static(dist, { index: false, maxAge: '1h', setHeaders: (res, p) => {
      if (p.endsWith('sw.js') || p.endsWith('index.html')) res.setHeader('Cache-Control', 'no-cache');
      else if (p.includes(`${path.sep}assets${path.sep}`)) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    } }));
    app.get(/^\/(?!api\/).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
  }

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, _next) => {
    let status = err.status || err.statusCode || 500;
    let message = err.message || 'Server error';
    if (err.code === 'LIMIT_FILE_SIZE') { status = 413; message = 'File too large'; }
    else if (err.name === 'MulterError') { status = 400; message = 'Too many files at once (10 at most)'; }
    if (status >= 500) console.error(`[${req.method} ${req.path}]`, err);
    if (status >= 500 && config.isProd && !err.expose) message = 'Something went wrong on our side. Please retry.';
    if (res.headersSent) return res.end();
    res.status(status).json({ error: message, code: err.code || undefined });
  });
  return app;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const app = createApp();
  app.listen(config.port, (err) => {
    // Express 5 also calls this when the port could not be opened.
    if (err) {
      console.error(err.code === 'EADDRINUSE'
        ? `StudyFlow did NOT start: port ${config.port} is already in use, probably by another StudyFlow still running. Stop it with Ctrl+C in its terminal, then try again.`
        : `StudyFlow did NOT start: ${err.message}`);
      process.exit(1);
    }
    startWorker();
    console.log(`StudyFlow AI running on ${config.appUrl}`);
    console.log(aiEnabled() ? `AI enabled (model ${config.model})` : 'AI disabled: set ANTHROPIC_API_KEY in .env to enable AI features.');
  });
}
