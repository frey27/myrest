/**
 * Puerto de inicio de sesión (docs/referencia/02-arquitectura.md, sección 8):
 * el núcleo solo conoce esta interfaz, nunca el adaptador real de Identity
 * Platform. El adaptador real (Google Identity Platform) se construye en el
 * ticket de despliegue que tenga una cuenta real de GCP (ticket 05);
 * mientras tanto todo el sistema corre contra el doble de abajo.
 */
export type ResultadoProveedorIdentidad =
  | { estado: 'activo'; idProveedor: string }
  | { estado: 'mfa_pendiente' }
  | { estado: 'token_vencido' }
  | { estado: 'usuario_deshabilitado' };

export interface ProveedorIdentidad {
  /** Registra al dueño de una sede nueva; exige 2FA activo para completarse. */
  registrarDueno(correo: string): Promise<ResultadoProveedorIdentidad>;
}
