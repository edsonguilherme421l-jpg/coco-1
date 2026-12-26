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
import {
  authorizeReasonRequest,
  createRateLimiter,
  resolveReasonAuthConfig,
  validateCompactedPayload,
  type ReasonAuthResult,
} from './server/reasonSecurity.ts';
import type { CompactedReasoningPayload } from './src/personagem/cognitive/geminiPayload.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

// Limite por IP (antes da autenticação, segura enxurrada) e por identidade
// autenticada (depois, protege a cota mesmo com IP rotativo).
const ipRateLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 40 });
const identityRateLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 30 });
const reasonCocoWithCascade = createCocoReasonOrchestrator();

function sendRateLimited(res: Response): void {
  res.setHeader('Retry-After', '60');
  res.status(429).json({
    ok: false,
    errorCode: 'RATE_LIMITED',
    message: 'Too many reasoning requests. Try again shortly.',
  });
}

type GuardResult =
  | { ok: true; payload: CompactedReasoningPayload }
  | { ok: false };

/**
 * Porta única dos endpoints de raciocínio: limite por IP -> autenticação
 * (sessão Supabase / segredo de servidor / local de desenvolvimento) ->
 * limite por identidade -> validação do payload. Nada chega ao provedor
 * de IA sem passar por aqui.
 */
async function guardReasonRequest(req: Request, res: Response): Promise<GuardResult> {
  const clientIp = req.ip || req.socket.remoteAddress || 'local';
  if (ipRateLimiter.isLimited(clientIp)) {
    sendRateLimited(res);
    return { ok: false };
  }

  const auth: ReasonAuthResult = await authorizeReasonRequest(
    {
      authorization: req.header('authorization'),
      sharedSecretHeader: req.header('x-coco-reason-secret'),
      remoteAddress: req.socket.remoteAddress,
    },
    resolveReasonAuthConfig(),
  );
  if (!auth.ok) {
    res.status(auth.status).json({
      ok: false,
      errorCode: auth.errorCode,
      message: auth.message,
    });
    return { ok: false };
  }

  const identityKey = auth.userId ? `user:${auth.userId}` : `${auth.via}:${clientIp}`;
  if (identityRateLimiter.isLimited(identityKey)) {
    sendRateLimited(res);
    return { ok: false };
  }

  const validation = validateCompactedPayload(req.body);
  if (!validation.ok) {
    res.status(400).json({
      ok: false,
      errorCode: 'INVALID_PAYLOAD',
      message: 'Invalid cognitive reasoning payload.',
    });
    return { ok: false };
  }

  return { ok: true, payload: validation.payload };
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
    // Em produção, só confirma que está no ar: quais provedores/modelo
    // estão configurados é detalhe interno.
    if (IS_PROD) {
      res.json({ ok: true });
      return;
    }
    res.json({
      ok: true,
      geminiConfigured: isGeminiServerConfigured(),
      openrouterConfigured: isOpenRouterServerConfigured(),
      model: COCO_GEMINI_MODEL,
    });
  });

  app.post('/api/coco/reason', async (req: Request, res: Response) => {
    const guard = await guardReasonRequest(req, res);
    if (!guard.ok) return;

    const result = await reasonCocoWithCascade(guard.payload);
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
    const guard = await guardReasonRequest(req, res);
    if (!guard.ok) return;

    // O cliente não escolhe modelo: campo `model` do corpo é descartado na
    // validação e o servidor usa só a allowlist de modelos gratuitos.
    const result = await reasonCocoWithOpenRouter(guard.payload);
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
