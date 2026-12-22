const LLAVE_USUARIO = 'myrest.idUsuario';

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
