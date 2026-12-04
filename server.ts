import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { WebSocket, WebSocketServer } from 'ws';
import { isGroupMember, type UserRecord } from './src/db/queries.ts';
import { resolveUserFromToken } from './src/middleware/auth.ts';
import { createExpressApp } from './src/serverApp.ts';

const PORT = Number(process.env.PORT) || 3000;

interface ClientMeta {
  user: UserRecord | null;
  groupIds: Set<number>;
}

const clients = new Map<WebSocket, ClientMeta>();

function broadcastToGroup(
  groupId: number,
  event: string,
  payload: Record<string, unknown> = {}
) {
  const message = JSON.stringify({
    type: 'group:changed',
    groupId,
    event,
    ...payload,
    timestamp: Date.now(),
  });

  for (const [ws, meta] of clients.entries()) {
    if (
      ws.readyState === WebSocket.OPEN &&
      meta.user !== null &&
      meta.groupIds.has(groupId)
    ) {
      ws.send(message);
    }
  }
}

const app = createExpressApp(broadcastToGroup);
const server = http.createServer(app);
const wss = new WebSocketServer({ noServer: true });

server.on('upgrade', (request, socket, head) => {
  const pathname = request.url ? request.url.split('?')[0] : '';
  if (pathname === '/ws') {
    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit('connection', ws, request);
    });
  }
});

wss.on('connection', (ws) => {
  clients.set(ws, { user: null, groupIds: new Set() });

  ws.on('message', async (raw) => {
    try {
      const data = JSON.parse(raw.toString()) as {
        type?: string;
        token?: string;
        groupId?: number;
      };
      const meta = clients.get(ws);
      if (!meta) return;

      if (data.type === 'auth' && typeof data.token === 'string') {
        const user = await resolveUserFromToken(data.token);
        if (user) {
          meta.user = user;
          ws.send(JSON.stringify({ type: 'auth:ok', userId: user.id }));
        } else {
          ws.send(JSON.stringify({ type: 'auth:error' }));
        }
        return;
      }

      if (data.type === 'subscribe' && typeof data.groupId === 'number') {
        if (!meta.user) return;
        const allowed = await isGroupMember(data.groupId, meta.user.id);
        if (allowed) {
          meta.groupIds.add(data.groupId);
          ws.send(JSON.stringify({ type: 'subscribed', groupId: data.groupId }));
        }
        return;
      }

      if (data.type === 'unsubscribe' && typeof data.groupId === 'number') {
        meta.groupIds.delete(data.groupId);
      }
    } catch {
      // Ignore malformed WebSocket frames
    }
  });

  ws.on('close', () => {
    clients.delete(ws);
  });
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        ws: { server },
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
