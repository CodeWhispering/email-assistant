/**
 * Demonstração: a verificação local funciona de verdade; escrever/revisar com IA só aparece se
 * a IA estiver configurada no .env (ou nunca, com --sem-ia).
 *   npm run build && npm run demo
 */
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const { loadEnvFile } = await import('../server/http.js');
await loadEnvFile(resolve(root, '.env'));
const { aiConfigFromEnv, createAi } = await import('../server/ai.js');
const { createMailServer } = await import('../server/app.js');

const i = process.argv.indexOf('--porta');
const port = Number(i >= 0 ? process.argv[i + 1] : 3060);
const ai = createAi(aiConfigFromEnv(process.argv.includes('--sem-ia') ? {} : process.env));
const dist = resolve(root, 'dist');
const server = createMailServer({ ai, staticDir: existsSync(dist) ? dist : null, rateLimit: { limit: 5000, windowMs: 60_000 } });
server.listen(port, '127.0.0.1', () => {
  console.log(`Demonstração em http://127.0.0.1:${port}${ai.config.configured ? '' : ' (IA não configurada: só verificação e estrutura)'}`);
  process.send?.({ ready: true, port });
});
const stop = () => server.close(() => process.exit(0));
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
