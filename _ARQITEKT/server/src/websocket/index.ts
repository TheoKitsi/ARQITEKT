import type { WebSocketServer, WebSocket } from 'ws';
import type { IncomingMessage } from 'http';
import { config } from '../config.js';
import { verifyToken } from '../services/auth.js';
import { createLogger } from '../services/logger.js';
import { resolveRegisteredProjectById } from '../services/projects.js';
import {
  createTerminalSession,
  reattachTerminalSession,
  writeTerminalInput,
  resizeTerminal,
  detachTerminalSession,
  destroyTerminalSession,
  destroyAllTerminals,
} from './terminal.js';

/* ------------------------------------------------------------------ */
/*  Cookie parser (minimal)                                            */
/* ------------------------------------------------------------------ */

function parseCookies(cookieHeader: string): Record<string, string> {
  const cookies: Record<string, string> = {};
  for (const pair of cookieHeader.split(';')) {
    const eqIdx = pair.indexOf('=');
    if (eqIdx > 0) {
      const key = pair.substring(0, eqIdx).trim();
      const val = pair.substring(eqIdx + 1).trim();
      cookies[key] = decodeURIComponent(val);
    }
  }
  return cookies;
}

/* ------------------------------------------------------------------ */
/*  Message protocol                                                   */
/* ------------------------------------------------------------------ */

interface WSMessage {
  type: string;
  payload?: unknown;
}

interface TerminalStartPayload {
  projectId?: string;
  cols?: number;
  rows?: number;
}

interface TerminalReattachPayload {
  sessionId: string;
  cols?: number;
  rows?: number;
}

interface TerminalResizePayload {
  cols: number;
  rows: number;
}

/* ------------------------------------------------------------------ */
/*  WebSocket server setup                                             */
/* ------------------------------------------------------------------ */

export function setupWebSocket(wss: WebSocketServer): void {
  wss.on('connection', (ws: WebSocket, req: IncomingMessage) => {
    // Auth check for WebSocket connections
    if (config.authEnabled) {
      const cookies = parseCookies(req.headers.cookie || '');
      const token = cookies.arqitekt_token;
      if (!token) {
        ws.close(4001, 'Authentication required');
        return;
      }
      try {
        verifyToken(token);
      } catch {
        ws.close(4001, 'Invalid or expired token');
        return;
      }
    }

    const log = createLogger('websocket');

    log.info('WebSocket client connected');

    ws.on('message', (raw: Buffer) => {
      try {
        const message = JSON.parse(raw.toString()) as WSMessage;
        void handleMessage(ws, message).catch((error: unknown) => {
          log.error({ err: error }, 'WebSocket message handling failed');
          ws.send(JSON.stringify({ type: 'terminal:error', payload: 'Operation failed' }));
        });
      } catch {
        ws.send(JSON.stringify({ type: 'error', payload: 'Invalid message format' }));
      }
    });

    ws.on('close', () => {
      // Detach WS but keep PTY alive for reconnection
      detachTerminalSession(ws);
      log.info('WebSocket client disconnected');
    });

    ws.on('error', (err) => {
      log.error({ err }, 'WebSocket error');
    });

    // Send initial connection confirmation
    ws.send(JSON.stringify({ type: 'connected', payload: { version: '2.0.0' } }));
  });
}

/* ------------------------------------------------------------------ */
/*  Message handler                                                    */
/* ------------------------------------------------------------------ */

async function handleMessage(ws: WebSocket, message: WSMessage): Promise<void> {
  if (message.type.startsWith('terminal:') && !config.terminalEnabled) {
    ws.send(JSON.stringify({ type: 'terminal:error', payload: 'Terminal is disabled' }));
    return;
  }

  switch (message.type) {
    case 'terminal:start': {
      const p = (message.payload ?? {}) as TerminalStartPayload;
      if (!p.projectId || !/^[\w-]+$/.test(p.projectId)) {
        ws.send(JSON.stringify({ type: 'terminal:error', payload: 'A valid projectId is required' }));
        return;
      }

      const cwd = await resolveRegisteredProjectById(p.projectId);
      if (!cwd) {
        ws.send(JSON.stringify({ type: 'terminal:error', payload: 'Project is not registered' }));
        return;
      }

      createTerminalSession(ws, cwd, p.cols ?? 80, p.rows ?? 24);
      break;
    }

    case 'terminal:reattach': {
      const p = (message.payload ?? {}) as TerminalReattachPayload;
      if (!p.sessionId || typeof p.sessionId !== 'string') {
        ws.send(JSON.stringify({ type: 'terminal:error', payload: 'sessionId required' }));
        return;
      }
      const ok = reattachTerminalSession(ws, p.sessionId, p.cols, p.rows);
      if (!ok) {
        ws.send(JSON.stringify({ type: 'terminal:session-expired', payload: { sessionId: p.sessionId } }));
      }
      break;
    }

    case 'terminal:input': {
      const data = typeof message.payload === 'string' ? message.payload : '';
      if (Buffer.byteLength(data, 'utf8') > 16 * 1024) {
        ws.send(JSON.stringify({ type: 'terminal:error', payload: 'Terminal input is too large' }));
        return;
      }
      writeTerminalInput(ws, data);
      break;
    }

    case 'terminal:resize': {
      const r = (message.payload ?? {}) as TerminalResizePayload;
      if (r.cols && r.rows) {
        resizeTerminal(ws, r.cols, r.rows);
      }
      break;
    }

    case 'terminal:stop':
      destroyTerminalSession(ws);
      break;

    case 'ping':
      ws.send(JSON.stringify({ type: 'pong' }));
      break;

    default:
      ws.send(JSON.stringify({
        type: 'error',
        payload: `Unknown message type: ${message.type}`,
      }));
  }
}

/**
 * Shutdown helper — kill all PTYs when the server exits.
 */
export { destroyAllTerminals };
