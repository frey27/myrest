// "nombre" a secas queda fuera a propósito: el catálogo de eventos lo usa
// legítimamente para roles, productos, locales, etc. (p. ej. rol.actualizado.nombre).
// El nombre de una persona siempre va calificado ("nombre_cliente") o es un
// alias/seudónimo (regla 6 de CLAUDE.md) — por eso solo se prohíben las
// variantes calificadas, nunca la palabra sola.
const CAMPOS_PROHIBIDOS = new Set([
  'dni', 'ruc', 'pasaporte', 'telefono', 'telefonocliente', 'celular',
  'correo', 'email', 'direccion', 'direccionentrega', 'apellido', 'apellidos',
  'nombrecompleto', 'nombrecliente', 'nombrereal', 'pin', 'pinusuario', 'pinhash',
]);

const PATRON_CORREO = /[^\s@]+@[^\s@]+\.[^\s@]+/;
// shortcut: un valor de 8 dígitos se trata como DNI aunque sea otro código numérico;
// ajustar si aparece un caso real de falso positivo (p. ej. un número de pedido de 8 dígitos).
const PATRON_DNI = /^\d{8}$/;

function normalizar(clave: string): string {
  return clave
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // quita acentos (é -> e)
    .toLowerCase()
    .replace(/[_\s-]/g, '');
}

function esValorSensible(valor: string): boolean {
  return PATRON_CORREO.test(valor) || PATRON_DNI.test(valor);
}

/**
 * Lanza si `valor` (recorrido recursivamente) contiene un campo cuyo nombre
 * es un dato personal conocido (regla 6 de CLAUDE.md: solo seudónimo de
 * cliente, nunca datos personales), o un valor con forma de correo o DNI
 * sin importar el nombre del campo — incluso dentro de un arreglo de
 * strings sueltos, sin un nombre de campo que lo acompañe.
 */
export function assertSinDatosPersonales(valor: unknown, ruta = ''): void {
  if (typeof valor === 'string') {
    if (esValorSensible(valor)) {
      throw new Error(`dato personal detectado en "${ruta || '(valor)'}" (valor con forma de correo o DNI)`);
    }
    return;
  }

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

    assertSinDatosPersonales(val, rutaCompleta);
  }
}
