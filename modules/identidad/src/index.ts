export type { ProveedorIdentidad, ResultadoProveedorIdentidad } from './proveedorIdentidad.js';
export { crearDobleProveedorIdentidad } from './dobleProveedorIdentidad.js';
export {
  localCreado,
  contenidoLocalCreado,
  rolActualizado,
  contenidoRolActualizado,
  usuarioCreado,
  contenidoUsuarioCreado,
  usuarioDesactivado,
  contenidoUsuarioDesactivado,
} from './eventos.js';
export { altaDeSedeYDueno, type DatosAltaSede } from './altaSede.js';
export { crearRol, actualizarPermisosDeRol, asignarRol, type DatosNuevoRol } from './roles.js';
export { verificarPermiso, SinPermisoError } from './permisos.js';
export { perteneceASede } from './sesion.js';
export { crearUsuario, desactivarUsuario, type DatosNuevoUsuario } from './usuarios.js';
