const LLAVE_USUARIO = 'myrest.idUsuario';
const LLAVE_ESTACION = 'myrest.idEstacion';

/**
 * Sin pantalla de login real todavía (Identity Platform, más adelante): la
 * sede es fija por terminal (variable de entorno, un solo piloto físico) y
 * el usuario se elige en la pantalla "quién soy" y queda en este navegador
 * hasta que lo cambien — mismo criterio de sesión sin firmar ya decidido
 * en los tickets 15/30.
 */
export function obtenerSedeId(): string {
  const sedeId = process.env.NEXT_PUBLIC_SEDE_ID;
  if (!sedeId) throw new Error('falta configurar NEXT_PUBLIC_SEDE_ID');
  return sedeId;
}

export function obtenerUsuarioElegido(): string | null {
  if (typeof window === 'undefined') return null;
  return window.localStorage.getItem(LLAVE_USUARIO);
}

export function elegirUsuario(idUsuario: string): void {
  window.localStorage.setItem(LLAVE_USUARIO, idUsuario);
}

export function olvidarUsuario(): void {
  window.localStorage.removeItem(LLAVE_USUARIO);
}

/** Igual que el usuario elegido: cada tablet de cocina se queda fija en su estación hasta que alguien la cambie. */
export function obtenerEstacionElegida(): string | null {
  if (typeof window === 'undefined') return null;
  return window.localStorage.getItem(LLAVE_ESTACION);
}

export function elegirEstacion(idEstacion: string): void {
  window.localStorage.setItem(LLAVE_ESTACION, idEstacion);
}

const LLAVE_TERMINAL = 'myrest.idTerminal';

/**
 * Identidad del dispositivo (no de la persona): se genera una sola vez por
 * tablet y queda fija, para que el dueño la autorice (`autorizarTerminal`,
 * ticket 17) antes de que el PIN de "marcar listo" (ticket 38) funcione ahí.
 */
export function obtenerTerminalId(): string {
  let idTerminal = window.localStorage.getItem(LLAVE_TERMINAL);
  if (!idTerminal) {
    idTerminal = crypto.randomUUID();
    window.localStorage.setItem(LLAVE_TERMINAL, idTerminal);
  }
  return idTerminal;
}
