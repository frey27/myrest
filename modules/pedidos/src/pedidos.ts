import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { withSede } from '@myrest/db';
import { appendToOutbox } from '@myrest/outbox';
import {
  pedidoCreado,
  contenidoPedidoCreado,
  pedidoConfirmado,
  contenidoPedidoConfirmado,
  pedidoModificado,
  contenidoPedidoModificado,
  pedidoCancelado,
  contenidoPedidoCancelado,
  ventaForzadaRegistrada,
  contenidoVentaForzadaRegistrada,
} from './eventos.js';
import { obtenerProductoEspejo } from './espejoProductos.js';
import { obtenerCuandoPasaACocina, type CuandoPasaACocina } from './parametros.js';

export class PedidoInvalidoError extends Error {}
export class ProductoAgotadoError extends Error {}

export type Canal = 'salon' | 'llevar' | 'delivery';

export interface DatosNuevoPedido {
  sedeId: string;
  canal: Canal;
  idUsuario: string;
  claveIdempotencia: string;
  mesa?: string;
  idCliente?: string;
  direccion?: string;
  zona?: string;
  telefono?: string;
}

function esViolacionDeUnicidad(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && (error as { code: unknown }).code === '23505';
}

function esViolacionDeCheck(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && (error as { code: unknown }).code === '23514';
}

/** Abre un pedido por canal; publica `pedido.creado`. Idempotente por `claveIdempotencia`. */
export async function crearPedido(pool: Pool, datos: DatosNuevoPedido): Promise<{ id: string; numero: number }> {
  if (datos.canal === 'delivery' && (!datos.direccion || !datos.zona || !datos.telefono)) {
    throw new PedidoInvalidoError('un pedido de delivery exige dirección, zona y teléfono');
  }

  return withSede(pool, datos.sedeId, async (client) => {
    const existente = await client.query<{ id: string; numero: number }>(
      'SELECT id, numero FROM pedidos WHERE clave_idempotencia = $1',
      [datos.claveIdempotencia],
    );
    if (existente.rows[0]) return existente.rows[0];

    const fecha = new Date().toISOString().slice(0, 10);
    const { rows: contador } = await client.query<{ numero: number }>(
      `INSERT INTO pedido_contadores (sede_id, fecha, siguiente_numero) VALUES ($1, $2, 2)
       ON CONFLICT (sede_id, fecha) DO UPDATE SET siguiente_numero = pedido_contadores.siguiente_numero + 1
       RETURNING siguiente_numero - 1 AS numero`,
      [datos.sedeId, fecha],
    );
    const numero = contador[0]!.numero;
    const id = randomUUID();

    try {
      await client.query(
        `INSERT INTO pedidos (id, sede_id, numero, fecha, canal, mesa, id_cliente, id_usuario, direccion, zona, telefono, clave_idempotencia)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
        [
          id,
          datos.sedeId,
          numero,
          fecha,
          datos.canal,
          datos.mesa ?? null,
          datos.idCliente ?? null,
          datos.idUsuario,
          datos.direccion ?? null,
          datos.zona ?? null,
          datos.telefono ?? null,
          datos.claveIdempotencia,
        ],
      );
    } catch (error) {
      if (esViolacionDeUnicidad(error)) {
        // Dos solicitudes con la misma clave de idempotencia llegaron a la
        // vez: la otra ganó la carrera y ya insertó su fila; se devuelve esa.
        const { rows } = await client.query<{ id: string; numero: number }>(
          'SELECT id, numero FROM pedidos WHERE clave_idempotencia = $1',
          [datos.claveIdempotencia],
        );
        return rows[0]!;
      }
      throw error;
    }

    await appendToOutbox(client, {
      id_evento: randomUUID(),
      id_local: datos.sedeId,
      tipo: pedidoCreado.tipo,
      version: pedidoCreado.version,
      ocurrido_en: new Date().toISOString(),
      id_entidad: id,
      id_correlacion: randomUUID(),
      actor: datos.idUsuario,
      contenido: contenidoPedidoCreado.parse({
        id_pedido: id,
        canal: datos.canal,
        mesa: datos.mesa,
        id_cliente: datos.idCliente,
        id_usuario: datos.idUsuario,
      }),
    });

    return { id, numero };
  });
}

/**
 * Agrega un ítem a un pedido en borrador: copia nombre y precio del espejo
 * local de productos (nunca de Carta directamente) en este momento, así que
 * un cambio de precio posterior no los altera. Un producto no disponible
 * (agotado, oculto, o que Pedidos nunca llegó a conocer) se rechaza.
 */
export async function agregarItem(
  pool: Pool,
  datos: { sedeId: string; pedidoId: string; idProducto: string; cantidad: number; nota?: string },
): Promise<{ id: string }> {
  return withSede(pool, datos.sedeId, async (client) => {
    // Mismo chequeo de estado que confirmarPedido: sin esto, se podía
    // seguir agregando ítems a un pedido ya enviado a cocina por fuera del
    // flujo controlado del ticket 25 (modificar un pedido confirmado).
    const { rows: pedidoRows } = await client.query<{ estado: string }>('SELECT estado FROM pedidos WHERE id = $1 FOR UPDATE', [
      datos.pedidoId,
    ]);
    const pedido = pedidoRows[0];
    if (!pedido) throw new PedidoInvalidoError('el pedido no existe en esta sede');
    if (pedido.estado !== 'borrador') {
      throw new PedidoInvalidoError('solo se pueden agregar ítems a un pedido en borrador; uno confirmado se edita con el flujo de modificación');
    }

    const producto = await obtenerProductoEspejo(client, { sedeId: datos.sedeId, idProducto: datos.idProducto });
    if (!producto || !producto.disponible) {
      throw new ProductoAgotadoError('el producto no está disponible para agregarlo a un pedido');
    }

    const id = randomUUID();
    try {
      await client.query(
        `INSERT INTO pedido_items (id, sede_id, pedido_id, id_producto, nombre, precio, cantidad, nota)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [id, datos.sedeId, datos.pedidoId, datos.idProducto, producto.nombre, producto.precio, datos.cantidad, datos.nota ?? null],
      );
    } catch (error) {
      if (esViolacionDeCheck(error)) throw new PedidoInvalidoError('la cantidad debe ser mayor a cero');
      throw error;
    }
    return { id };
  });
}

export interface PedidoDetalle {
  id: string;
  numero: number;
  canal: Canal;
  mesa?: string;
  items: { id: string; idProducto: string; nombre: string; precio: number; cantidad: number; nota?: string }[];
}

/** Lee un pedido con sus ítems, o `undefined` si no existe en la sede. */
export async function obtenerPedido(pool: Pool, datos: { sedeId: string; id: string }): Promise<PedidoDetalle | undefined> {
  return withSede(pool, datos.sedeId, async (client) => {
    const { rows } = await client.query<{ id: string; numero: number; canal: Canal; mesa: string | null }>(
      'SELECT id, numero, canal, mesa FROM pedidos WHERE id = $1',
      [datos.id],
    );
    const pedido = rows[0];
    if (!pedido) return undefined;

    const { rows: items } = await client.query<{
      id: string;
      id_producto: string;
      nombre: string;
      precio: number;
      cantidad: number;
      nota: string | null;
    }>('SELECT id, id_producto, nombre, precio, cantidad, nota FROM pedido_items WHERE pedido_id = $1 AND vigente = true', [datos.id]);

    return {
      id: pedido.id,
      numero: pedido.numero,
      canal: pedido.canal,
      mesa: pedido.mesa ?? undefined,
      items: items.map((i) => ({
        id: i.id,
        idProducto: i.id_producto,
        nombre: i.nombre,
        precio: i.precio,
        cantidad: i.cantidad,
        nota: i.nota ?? undefined,
      })),
    };
  });
}

export type MotivoConfirmacion = 'ordenar' | 'pagar' | 'manual';

const MOTIVO_ESPERADO: Record<CuandoPasaACocina, MotivoConfirmacion> = {
  al_ordenar: 'ordenar',
  al_pagar: 'pagar',
  manual: 'manual',
};

export interface PedidoConfirmado {
  subtotal: number;
  descuento: number;
  total: number;
}

/**
 * Confirma un pedido en borrador y lo envía a cocina: calcula subtotal,
 * descuento y total en el servidor (nunca a partir de un valor que mande
 * quien llama) y publica `pedido.confirmado` con la copia completa de las
 * líneas. `motivo` debe coincidir con el parámetro "cuándo pasa a cocina"
 * configurado por la sede (`ordenar`/`pagar`/`manual`); si no coincide, se
 * rechaza — todavía no es el momento de enviarlo.
 *
 * El motor de descuentos (sección 5, regla 5: reglas por producto,
 * categoría, monto, día, hora, cliente o canal, con modo de acumulación)
 * no existe todavía; `descuento` siempre es 0 aquí. No se inventa.
 *
 * La descomposición de combos por estación no se incluye en este evento:
 * ver la nota "Pendiente, no inventado" en docs/tickets/24-....md.
 */
export async function confirmarPedido(
  pool: Pool,
  datos: { sedeId: string; id: string; motivo: MotivoConfirmacion; idUsuario: string },
): Promise<PedidoConfirmado> {
  const parametro = await obtenerCuandoPasaACocina(pool, datos.sedeId);
  if (parametro === 'al_pagar') {
    // "motivo" es un dato que manda quien llama, no una prueba de que un
    // pago ocurrió de verdad (hallazgo de seguridad: bypass del motivo de
    // pago). Sin el módulo de Pagos no hay forma de verificar un pago real,
    // así que esta sede no puede confirmar pedidos todavía, sea cual sea
    // el motivo recibido.
    throw new PedidoInvalidoError('esta sede confirma pedidos al pagar, pero el módulo de Pagos todavía no existe para verificarlo');
  }
  if (MOTIVO_ESPERADO[parametro] !== datos.motivo) {
    throw new PedidoInvalidoError('el motivo de confirmación no corresponde al momento configurado para esta sede');
  }

  return withSede(pool, datos.sedeId, async (client) => {
    const { rows: pedidoRows } = await client.query<{ estado: string; canal: string }>(
      'SELECT estado, canal FROM pedidos WHERE id = $1 FOR UPDATE',
      [datos.id],
    );
    const pedido = pedidoRows[0];
    if (!pedido) throw new PedidoInvalidoError('el pedido no existe en esta sede');
    if (pedido.estado !== 'borrador') throw new PedidoInvalidoError('solo un pedido en borrador se puede confirmar');

    const { rows: items } = await client.query<{
      id_producto: string;
      nombre: string;
      precio: number;
      cantidad: number;
      nota: string | null;
    }>('SELECT id_producto, nombre, precio, cantidad, nota FROM pedido_items WHERE pedido_id = $1 AND vigente = true', [datos.id]);
    if (items.length === 0) throw new PedidoInvalidoError('un pedido sin ítems no se puede confirmar');

    const subtotal = items.reduce((suma, item) => suma + item.precio * item.cantidad, 0);
    const descuento = 0;
    const total = subtotal - descuento;

    await client.query("UPDATE pedidos SET estado = 'enviado', subtotal = $1, descuento = $2, total = $3 WHERE id = $4", [
      subtotal,
      descuento,
      total,
      datos.id,
    ]);

    const contenido = contenidoPedidoConfirmado.parse({
      id_pedido: datos.id,
      canal: pedido.canal,
      items: items.map((i) => ({
        id_producto: i.id_producto,
        nombre: i.nombre,
        cantidad: i.cantidad,
        precio_unitario: i.precio,
        notas: i.nota ?? undefined,
      })),
      subtotal,
      descuento,
      total,
    });

    await appendToOutbox(client, {
      id_evento: randomUUID(),
      id_local: datos.sedeId,
      tipo: pedidoConfirmado.tipo,
      version: pedidoConfirmado.version,
      ocurrido_en: new Date().toISOString(),
      id_entidad: datos.id,
      id_correlacion: randomUUID(),
      actor: datos.idUsuario,
      contenido,
    });

    return { subtotal, descuento, total };
  });
}

type TipoCambio = 'agregado' | 'quitado' | 'cantidad_cambiada';

interface Cambio {
  tipo: TipoCambio;
  id_producto: string;
  nombre: string;
  cantidad?: number;
  precio_unitario?: number;
}

/**
 * Modifica un pedido ya enviado a cocina: agrega, quita o cambia la
 * cantidad de ítems. Nada se borra — una línea tocada se marca
 * `vigente = false` y, si corresponde, se agrega una nueva con
 * `version` superior, conservando el historial completo. Publica
 * `pedido.modificado` con lo que cambió y el nuevo total.
 *
 * `autorizadoPor` es el id del encargado que ya verificó su PIN fuera de
 * este módulo (Pedidos no reimplementa la verificación de Identidad,
 * CLAUDE.md regla 2) — se exige siempre, porque esta función solo opera
 * sobre un pedido ya enviado ("en preparación", simplificado como
 * `estado = 'enviado'`: ver la nota del ticket 25). Antes de confirmar,
 * un pedido se sigue editando libremente con `agregarItem` (ticket 23).
 */
export async function modificarPedido(
  pool: Pool,
  datos: {
    sedeId: string;
    pedidoId: string;
    idUsuario: string;
    autorizadoPor: string;
    agregar?: { idProducto: string; cantidad: number; nota?: string }[];
    quitar?: string[];
    cambiarCantidad?: { itemId: string; cantidad: number }[];
  },
): Promise<{ totalNuevo: number }> {
  if (!datos.autorizadoPor) {
    throw new PedidoInvalidoError('se requiere autorización del encargado para modificar un pedido ya enviado a cocina');
  }

  return withSede(pool, datos.sedeId, async (client) => {
    const { rows: pedidoRows } = await client.query<{ estado: string; canal: string }>(
      'SELECT estado, canal FROM pedidos WHERE id = $1 FOR UPDATE',
      [datos.pedidoId],
    );
    const pedido = pedidoRows[0];
    if (!pedido) throw new PedidoInvalidoError('el pedido no existe en esta sede');
    if (pedido.estado !== 'enviado') {
      throw new PedidoInvalidoError('solo un pedido ya enviado a cocina se modifica con este flujo; uno en borrador se edita con agregarItem');
    }

    const cambios: Cambio[] = [];

    for (const nuevo of datos.agregar ?? []) {
      const producto = await obtenerProductoEspejo(client, { sedeId: datos.sedeId, idProducto: nuevo.idProducto });
      if (!producto || !producto.disponible) {
        throw new ProductoAgotadoError('el producto no está disponible para agregarlo a un pedido');
      }
      await client.query(
        `INSERT INTO pedido_items (id, sede_id, pedido_id, id_producto, nombre, precio, cantidad, nota)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [randomUUID(), datos.sedeId, datos.pedidoId, nuevo.idProducto, producto.nombre, producto.precio, nuevo.cantidad, nuevo.nota ?? null],
      );
      cambios.push({
        tipo: 'agregado',
        id_producto: nuevo.idProducto,
        nombre: producto.nombre,
        cantidad: nuevo.cantidad,
        precio_unitario: producto.precio,
      });
    }

    for (const itemId of datos.quitar ?? []) {
      const { rows } = await client.query<{ id_producto: string; nombre: string }>(
        'SELECT id_producto, nombre FROM pedido_items WHERE id = $1 AND pedido_id = $2 AND vigente = true FOR UPDATE',
        [itemId, datos.pedidoId],
      );
      const linea = rows[0];
      if (!linea) continue; // ya no vigente o no existe: nada que quitar
      await client.query('UPDATE pedido_items SET vigente = false WHERE id = $1', [itemId]);
      cambios.push({ tipo: 'quitado', id_producto: linea.id_producto, nombre: linea.nombre });
    }

    for (const cambio of datos.cambiarCantidad ?? []) {
      const { rows } = await client.query<{ id_producto: string; nombre: string; precio: number; version: number; nota: string | null }>(
        'SELECT id_producto, nombre, precio, version, nota FROM pedido_items WHERE id = $1 AND pedido_id = $2 AND vigente = true FOR UPDATE',
        [cambio.itemId, datos.pedidoId],
      );
      const linea = rows[0];
      if (!linea) continue;
      await client.query('UPDATE pedido_items SET vigente = false WHERE id = $1', [cambio.itemId]);
      await client.query(
        `INSERT INTO pedido_items (id, sede_id, pedido_id, id_producto, nombre, precio, cantidad, nota, version, vigente)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, true)`,
        [
          randomUUID(),
          datos.sedeId,
          datos.pedidoId,
          linea.id_producto,
          linea.nombre,
          linea.precio,
          cambio.cantidad,
          linea.nota,
          linea.version + 1,
        ],
      );
      cambios.push({
        tipo: 'cantidad_cambiada',
        id_producto: linea.id_producto,
        nombre: linea.nombre,
        cantidad: cambio.cantidad,
        precio_unitario: linea.precio,
      });
    }

    if (cambios.length === 0) throw new PedidoInvalidoError('no hay cambios que aplicar');

    const { rows: vigentes } = await client.query<{ precio: number; cantidad: number }>(
      'SELECT precio, cantidad FROM pedido_items WHERE pedido_id = $1 AND vigente = true',
      [datos.pedidoId],
    );
    const totalNuevo = vigentes.reduce((suma, item) => suma + item.precio * item.cantidad, 0);

    await client.query('UPDATE pedidos SET total = $1, subtotal = $1 WHERE id = $2', [totalNuevo, datos.pedidoId]);

    const contenido = contenidoPedidoModificado.parse({
      id_pedido: datos.pedidoId,
      canal: pedido.canal,
      cambios,
      total_nuevo: totalNuevo,
      autorizado_por: datos.autorizadoPor,
    });

    await appendToOutbox(client, {
      id_evento: randomUUID(),
      id_local: datos.sedeId,
      tipo: pedidoModificado.tipo,
      version: pedidoModificado.version,
      ocurrido_en: new Date().toISOString(),
      id_entidad: datos.pedidoId,
      id_correlacion: randomUUID(),
      // "actor" es quien pidió la modificación; "autorizado_por" (en el
      // contenido) es quien respondió por ella — pueden ser personas
      // distintas, igual que ya separa cancelarPedido (hallazgo de
      // seguridad: repudiación).
      actor: datos.idUsuario,
      contenido,
    });

    return { totalNuevo };
  });
}

/**
 * Cancela un pedido entero. El motivo es siempre obligatorio. Si el pedido
 * ya fue enviado a cocina (`estado = 'enviado'`, misma simplificación de
 * "en preparación" del ticket 25), se exige además `autorizadoPorEncargado`
 * — el id del encargado que ya verificó su PIN fuera de este módulo; antes
 * de confirmar, cualquiera puede cancelar con su propio `idUsuario`, sin
 * esa autorización.
 */
export async function cancelarPedido(
  pool: Pool,
  datos: { sedeId: string; pedidoId: string; motivo: string; idUsuario: string; autorizadoPorEncargado?: string },
): Promise<void> {
  if (!datos.motivo) throw new PedidoInvalidoError('el motivo de cancelación es obligatorio');

  return withSede(pool, datos.sedeId, async (client) => {
    const { rows } = await client.query<{ estado: string }>('SELECT estado FROM pedidos WHERE id = $1 FOR UPDATE', [datos.pedidoId]);
    const pedido = rows[0];
    if (!pedido) throw new PedidoInvalidoError('el pedido no existe en esta sede');
    if (pedido.estado === 'cancelado') throw new PedidoInvalidoError('el pedido ya está cancelado');
    if (pedido.estado === 'enviado' && !datos.autorizadoPorEncargado) {
      throw new PedidoInvalidoError('se requiere autorización del encargado para cancelar un pedido ya enviado a cocina');
    }

    const autorizadoPor = datos.autorizadoPorEncargado ?? datos.idUsuario;

    await client.query("UPDATE pedidos SET estado = 'cancelado', motivo_cancelacion = $1 WHERE id = $2", [
      datos.motivo,
      datos.pedidoId,
    ]);

    const contenido = contenidoPedidoCancelado.parse({
      id_pedido: datos.pedidoId,
      motivo: datos.motivo,
      autorizado_por: autorizadoPor,
    });

    await appendToOutbox(client, {
      id_evento: randomUUID(),
      id_local: datos.sedeId,
      tipo: pedidoCancelado.tipo,
      version: pedidoCancelado.version,
      ocurrido_en: new Date().toISOString(),
      id_entidad: datos.pedidoId,
      id_correlacion: randomUUID(),
      // "actor" es quien pidió la cancelación; "autorizado_por" (en el
      // contenido) es quien respondió por ella — pueden ser personas
      // distintas (un mozo pide, el encargado autoriza con su PIN). No se
      // descarta ninguna de las dos (hallazgo de seguridad: repudiación).
      actor: datos.idUsuario,
      contenido,
    });
  });
}

/**
 * Agrega a un pedido en borrador un producto marcado agotado, con PIN del
 * encargado (`autorizadoPorEncargado`, siempre obligatorio — a diferencia
 * de `agregarItem`, que sigue rechazando un agotado sin esto). `idUsuario`
 * es quien pide la venta forzada (puede ser otra persona distinta del
 * encargado que autoriza con su PIN) y queda como `actor` del evento,
 * igual que `cancelarPedido` separa a quien pide de quien autoriza. Marca
 * el pedido como venta forzada y publica `venta_forzada.registrada`.
 */
export async function agregarItemForzado(
  pool: Pool,
  datos: {
    sedeId: string;
    pedidoId: string;
    idProducto: string;
    cantidad: number;
    nota?: string;
    idUsuario: string;
    autorizadoPorEncargado: string;
  },
): Promise<{ id: string }> {
  if (!datos.autorizadoPorEncargado) {
    throw new PedidoInvalidoError('se requiere autorización del encargado para vender un producto agotado');
  }

  return withSede(pool, datos.sedeId, async (client) => {
    const { rows: pedidoRows } = await client.query<{ estado: string }>('SELECT estado FROM pedidos WHERE id = $1 FOR UPDATE', [
      datos.pedidoId,
    ]);
    const pedido = pedidoRows[0];
    if (!pedido) throw new PedidoInvalidoError('el pedido no existe en esta sede');
    if (pedido.estado !== 'borrador') {
      throw new PedidoInvalidoError('solo se puede forzar la venta en un pedido todavía en borrador');
    }

    const producto = await obtenerProductoEspejo(client, { sedeId: datos.sedeId, idProducto: datos.idProducto });
    if (!producto) {
      throw new ProductoAgotadoError('el producto no está disponible para agregarlo a un pedido');
    }
    if (!producto.activo) {
      // Oculto, no agotado: Carta lo retiró de la carta por otra razón
      // (producto.actualizado con activo:false), no porque se quedó sin
      // stock. El PIN del encargado autoriza vender algo agotado, no algo
      // que el dueño decidió esconder.
      throw new PedidoInvalidoError('el producto está oculto, no agotado; la venta forzada no aplica');
    }
    if (!producto.agotado) {
      throw new PedidoInvalidoError('el producto no está agotado; agrégalo con agregarItem en vez de forzar la venta');
    }

    const id = randomUUID();
    await client.query(
      `INSERT INTO pedido_items (id, sede_id, pedido_id, id_producto, nombre, precio, cantidad, nota)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [id, datos.sedeId, datos.pedidoId, datos.idProducto, producto.nombre, producto.precio, datos.cantidad, datos.nota ?? null],
    );
    await client.query('UPDATE pedidos SET tiene_venta_forzada = true WHERE id = $1', [datos.pedidoId]);

    const contenido = contenidoVentaForzadaRegistrada.parse({
      id_pedido: datos.pedidoId,
      id_producto: datos.idProducto,
      autorizado_por: datos.autorizadoPorEncargado,
    });

    await appendToOutbox(client, {
      id_evento: randomUUID(),
      id_local: datos.sedeId,
      tipo: ventaForzadaRegistrada.tipo,
      version: ventaForzadaRegistrada.version,
      ocurrido_en: new Date().toISOString(),
      id_entidad: datos.pedidoId,
      id_correlacion: randomUUID(),
      actor: datos.idUsuario,
      contenido,
    });

    return { id };
  });
}
