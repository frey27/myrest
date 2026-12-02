import { execFileSync } from 'node:child_process';
import { PubSub } from '@google-cloud/pubsub';

/**
 * Igual que `ensurePostgres` de `@myrest/db`: si `PUBSUB_EMULATOR_HOST` ya
 * viene en el entorno (CI, o un emulador propio del desarrollador), lo usa.
 * Si no, levanta su propio contenedor efímero del emulador oficial de
 * Google y lo apaga al llamar `stop()`.
 */
export interface EphemeralPubSub {
  host: string;
  port: number;
  stop: () => void;
}

function tryExecFileSync(cmd: string, args: string[]): void {
  try {
    execFileSync(cmd, args, { stdio: 'ignore' });
  } catch {
    // ignorado a propósito
  }
}

function startContainer(namePrefix: string): string {
  const containerName = `${namePrefix}-${process.pid}`;
  tryExecFileSync('docker', ['rm', '-f', containerName]);
  execFileSync('docker', [
    'run',
    '-d',
    '--name',
    containerName,
    '-p',
    '127.0.0.1::8085',
    'gcr.io/google.com/cloudsdktool/cloud-sdk:emulators',
    'gcloud',
    'beta',
    'emulators',
    'pubsub',
    'start',
    '--host-port=0.0.0.0:8085',
    '--project=myrest-local',
  ]);
  return containerName;
}

function getMappedPort(containerName: string): number {
  const output = execFileSync('docker', ['port', containerName, '8085']).toString().trim();
  const match = output.split('\n')[0]?.match(/:(\d+)$/);
  if (!match) throw new Error(`no se pudo leer el puerto publicado de ${containerName}: "${output}"`);
  return Number(match[1]);
}

async function waitForEmulator(host: string, port: number, timeoutMs = 60000): Promise<void> {
  process.env.PUBSUB_EMULATOR_HOST = `${host}:${port}`;
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const pubsub = new PubSub({ projectId: 'myrest-local' });
    try {
      await pubsub.getTopics();
      return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 1000));
    } finally {
      await pubsub.close().catch(() => undefined);
    }
  }
  throw new Error(`el emulador de Pub/Sub no respondió en ${host}:${port} tras ${timeoutMs}ms`);
}

export async function ensurePubSubEmulator(namePrefix: string): Promise<EphemeralPubSub> {
  const envHost = process.env.PUBSUB_EMULATOR_HOST;
  if (envHost) {
    const [host, portStr] = envHost.split(':');
    return { host, port: Number(portStr), stop: () => undefined };
  }
  const containerName = startContainer(namePrefix);
  const host = '127.0.0.1';
  const port = getMappedPort(containerName);
  await waitForEmulator(host, port);
  return { host, port, stop: () => tryExecFileSync('docker', ['rm', '-f', containerName]) };
}
