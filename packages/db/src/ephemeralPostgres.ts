import { execFileSync } from 'node:child_process';
import { Client } from 'pg';

/**
 * Da acceso a un Postgres real para pruebas, sin pasos manuales. Si el
 * entorno ya trae `PGPORT` (CI, o un Postgres propio del desarrollador), lo
 * usa tal cual. Si no, levanta su propio contenedor efímero (puerto al azar,
 * asignado por Docker) y lo apaga al llamar `stop()`.
 */
export interface EphemeralPostgres {
  host: string;
  port: number;
  stop: () => void;
}

function tryExecFileSync(cmd: string, args: string[]): void {
  try {
    execFileSync(cmd, args, { stdio: 'ignore' });
  } catch {
    // ignorado a propósito (p. ej. "docker rm" de un contenedor que no existe)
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
    '127.0.0.1::5432',
    '-e',
    'POSTGRES_PASSWORD=postgres',
    '-e',
    'POSTGRES_DB=myrest_test',
    'postgres:18-alpine',
  ]);
  return containerName;
}

function getMappedPort(containerName: string): number {
  const output = execFileSync('docker', ['port', containerName, '5432']).toString().trim();
  const match = output.split('\n')[0]?.match(/:(\d+)$/);
  if (!match) throw new Error(`no se pudo leer el puerto publicado de ${containerName}: "${output}"`);
  return Number(match[1]);
}

async function waitForPostgres(host: string, port: number, timeoutMs = 30000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const client = new Client({
      host,
      port,
      database: 'postgres',
      user: 'postgres',
      password: 'postgres',
      connectionTimeoutMillis: 1000,
    });
    try {
      await client.connect();
      await client.end();
      return;
    } catch {
      await client.end().catch(() => undefined);
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }
  throw new Error(`Postgres no respondió en ${host}:${port} tras ${timeoutMs}ms`);
}

export async function ensurePostgres(namePrefix: string): Promise<EphemeralPostgres> {
  const host = process.env.PGHOST ?? '127.0.0.1';
  const envPort = process.env.PGPORT ? Number(process.env.PGPORT) : null;
  if (envPort !== null) {
    return { host, port: envPort, stop: () => undefined };
  }
  const containerName = startContainer(namePrefix);
  const port = getMappedPort(containerName);
  await waitForPostgres(host, port);
  return { host, port, stop: () => tryExecFileSync('docker', ['rm', '-f', containerName]) };
}
