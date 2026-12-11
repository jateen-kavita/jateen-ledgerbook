import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { handler } from './handler';
import { localDatabase } from './local-db';

export async function startPreview(port: number, host = '127.0.0.1') {
  const database = await localDatabase(process.env.PREVIEW_DB ?? '.preview-db');
  // Set GEMINI_API_KEY in the terminal before starting the preview to try AI with the sample ledger.
  const dispatch = handler(database, { demo: true, ai: { key: process.env.GEMINI_API_KEY, model: process.env.GEMINI_MODEL, fallbackModel: process.env.GEMINI_FALLBACK_MODEL, budgetMs: 35000 } });
  const server = createServer(async (incoming, outgoing) => {
    try {
      const body: Buffer[] = [];
      let bytes = 0;
      for await (const chunk of incoming) {
        bytes += chunk.length;
        if (bytes > (incoming.url?.startsWith('/v1/ai/') ? 6_000_000 : 32_000)) {
          outgoing.writeHead(413).end();
          return;
        }
        body.push(chunk);
      }
      const headers = new Headers();
      for (const [name, value] of Object.entries(incoming.headers)) {
        if (typeof value === 'string') headers.set(name, value);
      }
      headers.set('x-local-ip', incoming.socket.remoteAddress ?? 'unknown');
      const url = new URL(incoming.url ?? '/', 'http://localhost');
      if (!url.pathname.startsWith('/v1/')) {
        outgoing.writeHead(404).end();
        return;
      }
      const response = await dispatch(new Request(url, {
        method: incoming.method, headers, body: body.length ? Buffer.concat(body) : undefined,
      }));
      outgoing.writeHead(response.status, Object.fromEntries(response.headers));
      outgoing.end(Buffer.from(await response.arrayBuffer()));
    } catch {
      if (!outgoing.headersSent) outgoing.writeHead(500, { 'Cache-Control': 'no-store' });
      outgoing.end();
    }
  });
  await new Promise<void>((ready, fail) => {
    server.once('error', fail);
    server.listen(port, host, ready);
  });
  return async () => {
    await new Promise<void>(ready => server.close(() => ready()));
    await database.close();
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const port = Number(process.env.PORT ?? 3011);
  await startPreview(port, process.env.PREVIEW_HOST ?? '127.0.0.1');
  console.log(`Fictional preview API is listening on port ${port}.`);
}
