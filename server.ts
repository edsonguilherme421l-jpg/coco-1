import express, { type Request, type Response } from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  COCO_GEMINI_MODEL,
  isGeminiServerConfigured,
} from './server/geminiReasoner.ts';
import {
  isOpenRouterServerConfigured,
  reasonCocoWithOpenRouter,
} from './server/openrouterReasoner.ts';
import { createCocoReasonOrchestrator } from './server/providerOrchestrator.ts';
import type { CompactedReasoningPayload } from './src/personagem/cognitive/geminiPayload.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQUESTS = 40;
const requestTimestampsByIp = new Map<string, number[]>();
const reasonCocoWithCascade = createCocoReasonOrchestrator();

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const prev = requestTimestampsByIp.get(ip) ?? [];
  const recent = prev.filter((ts) => now - ts < RATE_WINDOW_MS);
  if (recent.length >= RATE_MAX_REQUESTS) {
    requestTimestampsByIp.set(ip, recent);
    return true;
  }
  recent.push(now);
  requestTimestampsByIp.set(ip, recent);
  if (requestTimestampsByIp.size > 500) {
    for (const [key, list] of requestTimestampsByIp.entries()) {
      if (list.every((ts) => now - ts >= RATE_WINDOW_MS)) {
        requestTimestampsByIp.delete(key);
      }
    }
  }
  return false;
}

function isValidCompactedPayload(body: unknown): body is CompactedReasoningPayload {
  if (!body || typeof body !== 'object') return false;
  const b = body as Record<string, unknown>;
  if (typeof b.cycleNumber !== 'number' || !Number.isFinite(b.cycleNumber)) return false;
  if (b.cycleKind !== 'light' && b.cycleKind !== 'deep' && b.cycleKind !== 'reactive') {
    return false;
  }
  if (!b.personality || typeof b.personality !== 'object') return false;
  if (!b.emotional || typeof b.emotional !== 'object') return false;
  return true;
}

function sanitizeOptionalOpenRouterModel(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  return /^[a-zA-Z0-9._/-]{3,80}$/.test(trimmed) ? trimmed : undefined;
}

async function startServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    next();
  });
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/coco/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      geminiConfigured: isGeminiServerConfigured(),
      openrouterConfigured: isOpenRouterServerConfigured(),
      model: COCO_GEMINI_MODEL,
    });
  });

  app.post('/api/coco/reason', async (req: Request, res: Response) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'local';
    if (isRateLimited(clientIp)) {
      res.status(429).json({
        ok: false,
        errorCode: 'RATE_LIMITED',
        message: 'Too many reasoning requests. Try again shortly.',
      });
      return;
    }

    if (!isValidCompactedPayload(req.body)) {
      res.status(400).json({
        ok: false,
        errorCode: 'INVALID_PAYLOAD',
        message: 'Invalid cognitive reasoning payload.',
      });
      return;
    }

    const result = await reasonCocoWithCascade(req.body);
    if (!result.ok) {
      res.status(result.status).json({
        ok: false,
        provider: result.provider,
        model: result.model,
        fallbackUsed: result.fallbackUsed,
        primaryErrorCode: result.primaryErrorCode,
        errorCode: result.errorCode,
        message: result.message,
        diagnostic: result.diagnostic,
      });
      return;
    }

    res.json({
      ok: true,
      provider: result.provider,
      model: result.model,
      fallbackUsed: result.fallbackUsed,
      ...(result.primaryErrorCode ? { primaryErrorCode: result.primaryErrorCode } : {}),
      reasoning: result.reasoning,
    });
  });

  app.post('/api/coco/reason/openrouter', async (req: Request, res: Response) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'local';
    if (isRateLimited(clientIp)) {
      res.status(429).json({
        ok: false,
        errorCode: 'RATE_LIMITED',
        message: 'Too many reasoning requests. Try again shortly.',
      });
      return;
    }

    if (!isValidCompactedPayload(req.body)) {
      res.status(400).json({
        ok: false,
        errorCode: 'INVALID_PAYLOAD',
        message: 'Invalid cognitive reasoning payload.',
      });
      return;
    }

    const requestedModel = sanitizeOptionalOpenRouterModel(
      (req.body as { model?: unknown }).model,
    );
    const result = await reasonCocoWithOpenRouter(req.body, {
      model: requestedModel,
    });
    if (!result.ok) {
      res.status(result.status).json({
        ok: false,
        provider: result.provider,
        model: result.model,
        errorCode: result.errorCode,
        message: result.message,
        diagnostic: result.diagnostic,
      });
      return;
    }

    res.json({
      ok: true,
      provider: result.provider,
      model: result.model,
      reasoning: result.reasoning,
    });
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('/{*path}', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(
      `Coco server listening on http://0.0.0.0:${PORT} (${IS_PROD ? 'production' : 'development'})`,
    );
  });
}

startServer().catch((err) => {
  console.error('Failed to start Coco server:', err instanceof Error ? err.message : String(err));
  process.exit(1);
});
