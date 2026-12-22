import type { ProveedorIdentidad, ResultadoProveedorIdentidad } from './proveedorIdentidad.js';

/**
 * Doble de pruebas del puerto de inicio de sesión. Imita las respuestas y
 * fallos que la tabla de puertos de la arquitectura exige para este puerto
 * (token vencido, usuario deshabilitado), más el caso de 2FA sin completar.
 * Devuelve siempre `resultado` sin llamar a ningún servicio real.
 */
export function crearDobleProveedorIdentidad(resultado: ResultadoProveedorIdentidad): ProveedorIdentidad {
  return {
    registrarDueno: () => Promise.resolve(resultado),
  };
}
