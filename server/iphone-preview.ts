import { spawn } from 'node:child_process';
import { networkInterfaces } from 'node:os';
import { resolve } from 'node:path';
import { startPreview } from './preview';

const port = Number(process.env.LEDGERBOOK_SAMPLE_API_PORT ?? 3011);
const metroPort = Number(process.env.LEDGERBOOK_METRO_PORT ?? 8081);
const lan = process.env.LEDGERBOOK_LAN_HOST ?? Object.entries(networkInterfaces())
  .filter(([name]) => !/virtual|vmware|wsl|loopback|tunnel/i.test(name))
  .flatMap(([, addresses]) => addresses ?? [])
  .find(address => address.family === 'IPv4' && !address.internal && !address.address.startsWith('169.254.'))?.address;
const liveUrl = process.env.EXPO_PUBLIC_API_URL;
if (!lan) throw new Error('Connect this PC to Wi-Fi or set LEDGERBOOK_LAN_HOST to its LAN IP address.');
const closePreview = liveUrl ? undefined : await startPreview(port, lan);
const child = spawn(process.execPath, [resolve('node_modules/expo/bin/cli'), 'start', '--go', '--lan', '--port', String(metroPort), ...process.argv.slice(2)], {
  stdio: 'inherit',
  env: {
    ...process.env,
    REACT_NATIVE_PACKAGER_HOSTNAME: lan,
    EXPO_PUBLIC_API_URL: liveUrl ?? `http://${lan}:${port}`,
    EXPO_PUBLIC_SAMPLE_PREVIEW: liveUrl ? '0' : '1',
  },
});
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => child.kill(signal));
child.once('exit', async code => {
  await closePreview?.();
  process.exitCode = code ?? 0;
});
child.once('error', async error => {
  await closePreview?.();
  console.error(error.message);
  process.exitCode = 1;
});
