import { randomBytes, timingSafeEqual, scrypt as scryptCallback } from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(scryptCallback);
const LARGO_DERIVADO = 64;

/**
 * scrypt es lento y pesado en memoria a propósito (nativo de Node, sin
 * agregar una dependencia nueva): un PIN de 4 dígitos tiene poquísimas
 * combinaciones, así que si la base se filtra, probar las 10 000 contra un
 * hash rápido (p. ej. sha256) tomaría milisegundos — contra scrypt, no.
 */
export async function hashPin(pin: string): Promise<string> {
  const sal = randomBytes(16);
  const derivado = (await scrypt(pin, sal, LARGO_DERIVADO)) as Buffer;
  return `${sal.toString('hex')}:${derivado.toString('hex')}`;
}

export async function verificarPin(pin: string, hashAlmacenado: string): Promise<boolean> {
  const [salHex, hashHex] = hashAlmacenado.split(':');
  if (!salHex || !hashHex) return false;
  const sal = Buffer.from(salHex, 'hex');
  const esperado = Buffer.from(hashHex, 'hex');
  const derivado = (await scrypt(pin, sal, esperado.length)) as Buffer;
  return esperado.length === derivado.length && timingSafeEqual(esperado, derivado);
}
