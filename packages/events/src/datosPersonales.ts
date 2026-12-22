const CAMPOS_PROHIBIDOS = new Set([
  'dni', 'ruc', 'pasaporte', 'telefono', 'celular', 'correo', 'email',
  'direccion', 'apellido', 'apellidos', 'nombre', 'nombrecompleto', 'nombrecliente',
]);

const PATRON_CORREO = /[^\s@]+@[^\s@]+\.[^\s@]+/;
// shortcut: un valor de 8 dígitos se trata como DNI aunque sea otro código numérico;
// ajustar si aparece un caso real de falso positivo (p. ej. un número de pedido de 8 dígitos).
const PATRON_DNI = /^\d{8}$/;

function normalizar(clave: string): string {
  return clave.toLowerCase().replace(/[_\s]/g, '');
}

/**
 * Lanza si `valor` (recorrido recursivamente) contiene un campo cuyo nombre
 * es un dato personal conocido (regla 6 de CLAUDE.md: solo seudónimo de
 * cliente, nunca datos personales), o un valor con forma de correo o DNI
 * sin importar el nombre del campo.
 */
export function assertSinDatosPersonales(valor: unknown, ruta = ''): void {
  if (valor === null || typeof valor !== 'object') return;

  if (Array.isArray(valor)) {
    valor.forEach((item, i) => assertSinDatosPersonales(item, `${ruta}[${i}]`));
    return;
  }

  for (const [clave, val] of Object.entries(valor as Record<string, unknown>)) {
    const rutaCompleta = ruta ? `${ruta}.${clave}` : clave;

    if (CAMPOS_PROHIBIDOS.has(normalizar(clave))) {
      throw new Error(`dato personal detectado en "${rutaCompleta}" (campo prohibido: ${clave})`);
    }
    if (typeof val === 'string' && (PATRON_CORREO.test(val) || PATRON_DNI.test(val))) {
      throw new Error(`dato personal detectado en "${rutaCompleta}" (valor con forma de correo o DNI)`);
    }

    assertSinDatosPersonales(val, rutaCompleta);
  }
}
