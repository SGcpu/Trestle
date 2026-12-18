import readline from 'node:readline';

const TRESTLE_URL = (process.env.TRESTLE_URL || 'http://localhost:4000').replace(/\/$/, '');

async function forwardJsonRpc(line: string) {
  const trimmed = line.trim();
  if (!trimmed) return;

  let msg: { id?: string | number | null; method?: string };
  try {
    msg = JSON.parse(trimmed);
  } catch {
    return;
  }

  try {
    const res = await fetch(`${TRESTLE_URL}/mcp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
      },
      body: trimmed,
    });

    const text = await res.text();
    if (!text.trim()) return;

    // Handle either plain JSON or SSE-wrapped JSON-RPC response
    if (res.headers.get('content-type')?.includes('text/event-stream')) {
      for (const part of text.split('\n')) {
        if (part.startsWith('data: ')) {
          const payload = part.slice(6).trim();
          if (payload) process.stdout.write(`${payload}\n`);
        }
      }
    } else {
      process.stdout.write(`${text.trim()}\n`);
    }
  } catch (err) {
    if (msg.id !== undefined && msg.id !== null) {
      const errResp = {
        jsonrpc: '2.0',
        id: msg.id,
        error: {
          code: -32603,
          message: `Failed to reach Trestle at ${TRESTLE_URL}/mcp: ${(err as Error).message}`,
        },
      };
      process.stdout.write(`${JSON.stringify(errResp)}\n`);
    }
  }
}

console.error(`Trestle stdio MCP bridge connected to ${TRESTLE_URL}/mcp`);

const rl = readline.createInterface({
  input: process.stdin,
  crlfDelay: Infinity,
});

rl.on('line', (line) => {
  void forwardJsonRpc(line);
});
