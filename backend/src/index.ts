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

app.use(
  cors({
    origin: (origin, callback) => {
      const normalizedOrigin = origin ? origin.replace(/\/$/, '') : '';
      if (!origin || allowedOrigins.includes(normalizedOrigin) || !isProd) {
        callback(null, true);
      } else {
        callback(new Error(`CORS blocked for origin: ${origin}`));
      }
    },
    credentials: true,
    allowedHeaders: ['Content-Type', 'Authorization', 'Mcp-Session-Id', 'Accept'],
    exposedHeaders: ['Mcp-Session-Id'],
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

// Serve built frontend (single-service production deployment on Render)
const frontendDistPath = path.resolve(__dirname, '../../frontend/dist');
const frontendIndexPath = path.join(frontendDistPath, 'index.html');

if (fs.existsSync(frontendDistPath) && fs.existsSync(frontendIndexPath)) {
  app.use(express.static(frontendDistPath));

  // SPA fallback placed AFTER /health, /api, and /mcp so API/MCP routes are never intercepted
  app.use((req, res, next) => {
    if (
      req.method === 'GET' &&
      !req.path.startsWith('/api') &&
      !req.path.startsWith('/mcp') &&
      req.path !== '/health'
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
