// Inicia ou gerencia o Cloudflare Tunnel do VidEita via Docker Compose.
// Não requer dependências extras nem conta Cloudflare para links públicos rápidos (*.trycloudflare.com).
//
// Uso:
//   node cloudflare.js          -> Sobe o VidEita + Cloudflare Tunnel e exibe o link público HTTPS
//   node cloudflare.js --url    -> Exibe o link público atual do túnel em execução
//   node cloudflare.js --stop   -> Encerra apenas o túnel Cloudflare

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT_DIR = __dirname;
const QUICK_URL_REGEX = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/gi;

const parseEnvFile = (filePath) => {
  if (!fs.existsSync(filePath)) return {};
  const result = {};
  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = line.slice(0, eqIndex).trim();
    let value = line.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    result[key] = value;
  }
  return result;
};

const loadConfig = () => {
  const fromEnv = parseEnvFile(path.join(ROOT_DIR, '.env'));
  const fromCf = parseEnvFile(path.join(ROOT_DIR, '.env.cloudflare'));
  return { ...fromEnv, ...fromCf, ...process.env };
};

const runCompose = (args, env, { inherit = false } = {}) => {
  const res = spawnSync('docker', ['compose', ...args], {
    cwd: ROOT_DIR,
    env,
    encoding: 'utf8',
    stdio: inherit ? 'inherit' : 'pipe',
  });

  if (res.error) {
    throw new Error(`Não foi possível executar o Docker Compose: ${res.error.message}`);
  }
  return res;
};

const extractLatestQuickUrl = (output) => {
  const matches = String(output || '').match(QUICK_URL_REGEX);
  if (!matches || !matches.length) return null;
  return matches[matches.length - 1];
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const getQuickUrlFromLogs = (env) => {
  const res = runCompose(['--profile', 'cloudflare', 'logs', '--no-color', '--tail', '100', 'cloudflared'], env);
  return extractLatestQuickUrl(`${res.stdout || ''}\n${res.stderr || ''}`);
};

const waitForQuickUrl = async (env, timeoutMs = 45000) => {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    const url = getQuickUrlFromLogs(env);
    if (url) return url;
    await sleep(1500);
  }
  return null;
};

const stopTunnels = (env) => {
  runCompose(['--profile', 'cloudflare', '--profile', 'cloudflare-named', 'stop', 'cloudflared', 'cloudflared-named'], env, { inherit: true });
  runCompose(['--profile', 'cloudflare', '--profile', 'cloudflare-named', 'rm', '-f', 'cloudflared', 'cloudflared-named'], env, { inherit: true });
  console.log('Túnel Cloudflare encerrado.');
};

const ensureDockerRunning = (env) => {
  const res = spawnSync('docker', ['info'], {
    cwd: ROOT_DIR,
    env,
    encoding: 'utf8',
    stdio: 'pipe',
  });
  if (res.error || res.status !== 0) {
    console.error('Docker Desktop não está em execução.');
    console.error('Abra o Docker Desktop, aguarde iniciar e execute novamente: node cloudflare.js');
    process.exit(1);
  }
};

const main = async () => {
  const args = new Set(process.argv.slice(2));
  const env = loadConfig();

  ensureDockerRunning(env);

  if (args.has('--stop')) {
    stopTunnels(env);
    return;
  }

  if (args.has('--url')) {
    const url = getQuickUrlFromLogs(env);
    if (!url) {
      console.error('Nenhum link público Cloudflare ativo encontrado. Inicie com: node cloudflare.js');
      process.exit(1);
    }
    console.log(url);
    return;
  }

  const token = String(env.CLOUDFLARE_TUNNEL_TOKEN || '').trim();
  const hasNamedToken = Boolean(token && token !== 'SEU_TOKEN_AQUI');

  if (hasNamedToken) {
    console.log('Iniciando VidEita com Cloudflare Named Tunnel (domínio fixo)...');
    const up = runCompose(['--profile', 'cloudflare-named', 'up', '-d'], env, { inherit: true });
    if (up.status !== 0) process.exit(up.status || 1);

    console.log('\nCloudflare Named Tunnel ativo!');
    if (env.CLOUDFLARE_PUBLIC_URL) {
      console.log(`VidEita online em: ${env.CLOUDFLARE_PUBLIC_URL}`);
    } else {
      console.log('Acesse pelo domínio público configurado no painel Cloudflare Zero Trust.');
    }
    console.log('Para encerrar o túnel: node cloudflare.js --stop');
    return;
  }

  console.log('Iniciando VidEita + Cloudflare Quick Tunnel (link público HTTPS)...');
  const up = runCompose(['--profile', 'cloudflare', 'up', '-d'], env, { inherit: true });
  if (up.status !== 0) process.exit(up.status || 1);

  console.log('Aguardando a Cloudflare gerar o link público...');
  const url = await waitForQuickUrl(env);

  if (!url) {
    console.error('\nNão foi possível detectar o link público nos logs do cloudflared dentro do tempo limite.');
    console.error('Verifique com: docker compose --profile cloudflare logs -f cloudflared');
    process.exit(1);
  }

  console.log('\n==============================================================');
  console.log('VidEita online publicamente via Cloudflare Tunnel:');
  console.log(`  ${url}`);
  console.log('==============================================================');
  console.log('\nComandos úteis:');
  console.log('  Ver link novamente : node cloudflare.js --url');
  console.log('  Encerrar túnel     : node cloudflare.js --stop');
};

main().catch((err) => {
  console.error(`Erro no Cloudflare Tunnel: ${err.message}`);
  process.exit(1);
});
