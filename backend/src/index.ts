import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

import express from 'express';
import cors from 'cors';
import { authRouter } from './routes/auth.js';
import { commerceRouter } from './routes/commerce.js';
import { chatRouter } from './routes/chat.js';
import { mcpRouter } from './mcp/server.js';

const app = express();
const PORT = Number(process.env.PORT || 4000);

const isProd = process.env.NODE_ENV === 'production';

const allowedOrigins = [
  ...(!isProd ? ['http://localhost:5173', 'http://127.0.0.1:5173'] : []),
  ...(process.env.FRONTEND_URL
    ? process.env.FRONTEND_URL.split(',').map((s) => s.trim().replace(/\/$/, '')).filter(Boolean)
    : []),
];

// Resolve built frontend (single-service production deployment on Render)
const frontendDistPath = path.resolve(__dirname, '../../frontend/dist');
const frontendIndexPath = path.join(frontendDistPath, 'index.html');
const hasBuiltFrontend =
  fs.existsSync(frontendDistPath) && fs.existsSync(frontendIndexPath);

// Serve static frontend assets BEFORE CORS middleware so CSS/JS/images always serve with proper MIME types
if (hasBuiltFrontend) {
  app.use(express.static(frontendDistPath));
}

app.use(
  cors((req, callback) => {
    const origin = req.headers.origin;
    const normalizedOrigin = origin ? origin.replace(/\/$/, '') : '';
    const forwardedHost = req.headers['x-forwarded-host'];
    const reqHost = Array.isArray(forwardedHost)
      ? forwardedHost[0]
      : forwardedHost || req.headers.host || '';

    let isSameOrigin = false;
    if (origin && reqHost) {
      try {
        isSameOrigin = new URL(origin).host === reqHost;
      } catch {
        isSameOrigin = false;
      }
    }

    const isAllowed =
      !origin ||
      !isProd ||
      isSameOrigin ||
      allowedOrigins.includes(normalizedOrigin);

    callback(null, {
      origin: isAllowed ? true : false,
      credentials: true,
      allowedHeaders: ['Content-Type', 'Authorization', 'Mcp-Session-Id', 'Accept'],
      exposedHeaders: ['Mcp-Session-Id'],
    });
  })
);

app.use(express.json({ limit: '2mb' }));

// Lightweight health check (no LLM calls)
app.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'twiggy-genie-backend' });
});

// REST API routes
app.use('/api', authRouter);
app.use('/api', commerceRouter);
app.use('/api', chatRouter);

// Remote authenticated MCP server (Streamable HTTP)
app.use('/mcp', mcpRouter);

// SPA fallback placed AFTER /health, /api, /mcp, and static assets
// Never serve index.html for missing /assets/* or files with extensions (prevents text/html MIME errors)
if (hasBuiltFrontend) {
  app.use((req, res, next) => {
    if (
      req.method === 'GET' &&
      !req.path.startsWith('/api') &&
      !req.path.startsWith('/mcp') &&
      !req.path.startsWith('/assets/') &&
      req.path !== '/health' &&
      !path.extname(req.path)
    ) {
      res.sendFile(frontendIndexPath);
      return;
    }
    next();
  });
}

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Twiggy Genie server listening on http://0.0.0.0:${PORT}`);
  console.log(`MCP endpoint available at /mcp`);
  if (fs.existsSync(frontendIndexPath)) {
    console.log(`Serving built frontend from ${frontendDistPath}`);
  }
});
