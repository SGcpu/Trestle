import 'dotenv/config';
import os from 'node:os';
import { buildApp } from './app.js';

export function getLanIpv4(): string {
  const ifaces = os.networkInterfaces();
  for (const entries of Object.values(ifaces)) {
    if (!entries) continue;
    for (const entry of entries) {
      if (entry.family === 'IPv4' && !entry.internal) {
        return entry.address;
      }
    }
  }
  return '127.0.0.1';
}

function parseSeedArg(argv: string[]): string | undefined {
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--seed' && argv[i + 1]) {
      return argv[i + 1];
    }
    if (arg.startsWith('--seed=')) {
      return arg.slice('--seed='.length);
    }
  }
  return process.env.TRESTLE_SEED_FILE || undefined;
}

async function main() {
  const port = Number(process.env.PORT || 4000);
  const host = process.env.HOST || '0.0.0.0';
  const seedFile = parseSeedArg(process.argv.slice(2));

  const { app, seedSummary, close } = await buildApp({
    port,
    enableWorker: true,
    mountFrontend: true,
    seedFile,
  });

  await app.listen({ port, host });
  const lanIp = getLanIpv4();

  console.log('');
  console.log('==============================================================');
  console.log('  Trestle — Offline Indian FinTech Infrastructure Simulator');
  console.log('==============================================================');
  console.log(`  Local Console : http://localhost:${port}`);
  console.log(`  LAN Access    : http://${lanIp}:${port}`);
  console.log(`  JWKS Endpoint : http://localhost:${port}/.well-known/jwks.json`);
  console.log(`  Health Check  : http://localhost:${port}/health`);
  if (seedSummary) {
    console.log(`  ${seedSummary}`);
  }
  console.log('--------------------------------------------------------------');
  console.log('  Default Workspace : dev_sandbox_01');
  console.log('  Client ID         : cli_opensetu_dev_01');
  console.log('  Client Secret     : sec_opensetu_dev_secret_01');
  console.log('  Product Inst ID   : pi_opensetu_dev_01');
  console.log('--------------------------------------------------------------');
  console.log('  SIMULATOR ONLY: Trestle is an offline developer/educational');
  console.log('  sandbox with no affiliation to RBI, ReBIT, NPCI, UIDAI, or');
  console.log('  Setu (Pine Labs). Never use with real customer PII or live');
  console.log('  financial credentials.');
  console.log('==============================================================');
  console.log('');

  const shutdown = async () => {
    await close();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('Failed to start Trestle:', err);
  process.exit(1);
});
