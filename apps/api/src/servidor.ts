import Fastify, { type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import type { Pool } from 'pg';
import { perteneceASede, verificarPermiso, listarUsuariosActivos, SinPermisoError } from '@myrest/identidad';
import { actualizarProducto, marcarAgotado, reponerProducto, listarProductos, ProductoInvalidoError } from '@myrest/carta';
import { crearPedido, agregarItem, confirmarPedido, modificarPedido, cancelarPedido, PedidoInvalidoError, ProductoAgotadoError } from '@myrest/pedidos';
import { listarEstaciones, listarItemsDeEstacion } from '@myrest/cocina';

declare module 'fastify' {
  interface FastifyRequest {
    sedeId: string;
    idUsuario: string;
  }
}

// Mismo criterio exacto que ya decidió y documentó el ticket 15 para
// Tiempo real: sin esquema de token propio — construir uno aquí sería
// inventar una pieza de seguridad que el proyecto ya delegó a Identity
// Platform. La sesión es `{sedeId, idUsuario}` sin firmar, por cabecera;
// solo se verifica que idUsuario de verdad pertenezca a esa sede
// (`perteneceASede`, igual que hace Tiempo real antes de unir una
// conexión a su sala). No exponer este servicio a una red que no sea de
// confianza mientras tanto.
const UUID_CANONICO = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function normalizarId(valor: string): string {
  return valor.trim().toLowerCase();
}

function esUuidCanonico(valor: string): boolean {
  return UUID_CANONICO.test(valor);
}

/** 400/404/409 para un error de dominio conocido; `undefined` si no lo es (deja que Fastify lo trate como 500). */
function esErrorDeValidacionZod(error: unknown): boolean {
  return error instanceof Error && error.name === 'ZodError';
}

function codigoDeError(error: unknown): number | undefined {
  if (error instanceof SinPermisoError) return 403;
  if (error instanceof ProductoAgotadoError) return 409;
  if (error instanceof ProductoInvalidoError || error instanceof PedidoInvalidoError) return 400;
  if (esErrorDeValidacionZod(error)) return 400;
  return undefined;
}

// Un ZodError trae el detalle de cada campo inválido en su propio mensaje
// (nombres y formatos internos) — no es algo que el cliente deba ver.
function mensajeDeError(error: unknown): string {
  if (esErrorDeValidacionZod(error)) return 'datos inválidos';
  return (error as Error).message;
}

export function crearServidorApi(pool: Pool): FastifyInstance {
  const app = Fastify();

  // apps/web corre en otro origen (otro puerto) incluso en el mismo
  // equipo; sin esto el navegador bloquea toda petición desde la pantalla
  // antes de que llegue aquí. Configurable porque el origen cambia entre
  // desarrollo local, pruebas e2e y producción.
  void app.register(cors, {
    origin: process.env.CORS_ORIGIN ?? 'http://localhost:3100',
    methods: ['GET', 'POST', 'PATCH'],
    allowedHeaders: ['content-type', 'x-sede-id', 'x-usuario-id'],
  });

  app.get('/salud', async () => ({ estado: 'ok' }));

  // Sin pantalla de login todavía (Identity Platform, más adelante): esta
  // ruta solo necesita saber la sede (fija por terminal) para listar a
  // quién elegir en la pantalla "quién soy" — por eso es la única, aparte
  // de /salud, que no exige también x-usuario-id.
  app.get('/usuarios', async (request, reply) => {
    const sedeIdCrudo = request.headers['x-sede-id'];
    if (typeof sedeIdCrudo !== 'string') {
      return reply.code(401).send({ error: 'falta la cabecera x-sede-id' });
    }
    const sedeId = normalizarId(sedeIdCrudo);
    if (!esUuidCanonico(sedeId)) {
      return reply.code(401).send({ error: 'x-sede-id no tiene forma de UUID válida' });
    }
    const usuarios = await listarUsuariosActivos(pool, sedeId);
    return reply.code(200).send(usuarios);
  });

  app.addHook('preHandler', async (request, reply) => {
    if (request.url === '/salud' || request.url === '/usuarios') return;

    const sedeIdCrudo = request.headers['x-sede-id'];
    const idUsuarioCrudo = request.headers['x-usuario-id'];
    if (typeof sedeIdCrudo !== 'string' || typeof idUsuarioCrudo !== 'string') {
      await reply.code(401).send({ error: 'faltan las cabeceras x-sede-id / x-usuario-id' });
      return;
    }

    const sedeId = normalizarId(sedeIdCrudo);
    const idUsuario = normalizarId(idUsuarioCrudo);
    if (!esUuidCanonico(sedeId) || !esUuidCanonico(idUsuario)) {
      await reply.code(401).send({ error: 'x-sede-id / x-usuario-id no tienen forma de UUID válida' });
      return;
    }

    if (!(await perteneceASede(pool, { sedeId, idUsuario }))) {
      await reply.code(403).send({ error: 'el usuario no pertenece a esta sede' });
      return;
    }

    // Nunca de `request.body`: lo que manda el cuerpo de la petición no
    // puede sustituir la identidad ya verificada de la sesión (hallazgo de
    // seguridad: mass assignment / cross-tenant write, suplantación).
    request.sedeId = sedeId;
    request.idUsuario = idUsuario;
  });

  async function exigirPermiso(request: { sedeId: string; idUsuario: string }, permiso: string): Promise<void> {
    await verificarPermiso(pool, { sedeId: request.sedeId, idUsuario: request.idUsuario, permiso });
  }

  // Lectura simple (ver la carta): cualquier usuario activo de la sede la
  // necesita para hacer su trabajo (cajero, mesero, cocina), no solo quien
  // puede editarla — por eso no exige un permiso aparte, a diferencia de
  // las rutas que escriben.
  app.get<{ Querystring: { buscar?: string } }>('/productos', async (request, reply) => {
    const productos = await listarProductos(pool, { sedeId: request.sedeId, buscar: request.query.buscar });
    return reply.code(200).send(productos);
  });

  app.get('/cocina/estaciones', async (request, reply) => {
    const estaciones = await listarEstaciones(pool, request.sedeId);
    return reply.code(200).send(estaciones);
  });

  app.get<{ Params: { id: string } }>('/cocina/estaciones/:id/items', async (request, reply) => {
    const items = await listarItemsDeEstacion(pool, { sedeId: request.sedeId, idEstacion: request.params.id });
    return reply.code(200).send(items);
  });

  app.patch<{ Params: { id: string }; Body: { nombre?: string; precio?: number; idCategoria?: string; afectaIgv?: boolean } }>(
    '/productos/:id',
    async (request, reply) => {
      try {
        await exigirPermiso(request, 'editar_carta');
        const { nombre, precio, idCategoria, afectaIgv } = request.body;
        await actualizarProducto(pool, { sedeId: request.sedeId, idUsuario: request.idUsuario, id: request.params.id, nombre, precio, idCategoria, afectaIgv });
        return reply.code(204).send();
      } catch (error) {
        const codigo = codigoDeError(error);
        if (!codigo) throw error;
        return reply.code(codigo).send({ error: mensajeDeError(error) });
      }
    },
  );

  app.post<{ Params: { id: string }; Body: { horaReposicion?: string } }>('/productos/:id/agotado', async (request, reply) => {
    try {
      await exigirPermiso(request, 'editar_carta');
      await marcarAgotado(pool, {
        sedeId: request.sedeId,
        id: request.params.id,
        marcadoPor: request.idUsuario,
        horaReposicion: request.body?.horaReposicion,
      });
      return reply.code(204).send();
    } catch (error) {
      const codigo = codigoDeError(error);
      if (!codigo) throw error;
      return reply.code(codigo).send({ error: mensajeDeError(error) });
    }
  });

  app.post<{ Params: { id: string } }>('/productos/:id/reponer', async (request, reply) => {
    try {
      await exigirPermiso(request, 'editar_carta');
      await reponerProducto(pool, { sedeId: request.sedeId, id: request.params.id, marcadoPor: request.idUsuario });
      return reply.code(204).send();
    } catch (error) {
      const codigo = codigoDeError(error);
      if (!codigo) throw error;
      return reply.code(codigo).send({ error: mensajeDeError(error) });
    }
  });

  app.post<{
    Body: {
      canal: 'salon' | 'llevar' | 'delivery';
      claveIdempotencia: string;
      mesa?: string;
      idCliente?: string;
      direccion?: string;
      zona?: string;
      telefono?: string;
    };
  }>('/pedidos', async (request, reply) => {
    try {
      await exigirPermiso(request, 'tomar_pedido');
      const { canal, claveIdempotencia, mesa, idCliente, direccion, zona, telefono } = request.body;
      const resultado = await crearPedido(pool, {
        sedeId: request.sedeId,
        idUsuario: request.idUsuario,
        canal,
        claveIdempotencia,
        mesa,
        idCliente,
        direccion,
        zona,
        telefono,
      });
      return reply.code(201).send(resultado);
    } catch (error) {
      const codigo = codigoDeError(error);
      if (!codigo) throw error;
      return reply.code(codigo).send({ error: mensajeDeError(error) });
    }
  });

  app.post<{ Params: { id: string }; Body: { idProducto: string; cantidad: number; nota?: string } }>(
    '/pedidos/:id/items',
    async (request, reply) => {
      try {
        await exigirPermiso(request, 'tomar_pedido');
        const { idProducto, cantidad, nota } = request.body;
        const resultado = await agregarItem(pool, { sedeId: request.sedeId, pedidoId: request.params.id, idProducto, cantidad, nota });
        return reply.code(201).send(resultado);
      } catch (error) {
        const codigo = codigoDeError(error);
        if (!codigo) throw error;
        return reply.code(codigo).send({ error: mensajeDeError(error) });
      }
    },
  );

  app.post<{ Params: { id: string }; Body: { motivo: 'ordenar' | 'manual' | string } }>(
    '/pedidos/:id/confirmar',
    async (request, reply) => {
      // "pagar" nunca es un motivo que un cliente HTTP pueda afirmar: no es
      // prueba de que un pago ocurrió de verdad (hallazgo de seguridad,
      // mismo principio que ya aplica confirmarPedido puertas adentro —
      // aquí se rechaza antes incluso de llegar a esa capa, para que esta
      // ruta nunca ofrezca ese valor como algo que el cliente controla).
      if (request.body.motivo !== 'ordenar' && request.body.motivo !== 'manual') {
        return reply.code(400).send({ error: 'motivo no permitido: solo "ordenar" o "manual" desde esta ruta' });
      }

      try {
        await exigirPermiso(request, 'tomar_pedido');
        const resultado = await confirmarPedido(pool, {
          sedeId: request.sedeId,
          id: request.params.id,
          motivo: request.body.motivo,
          idUsuario: request.idUsuario,
        });
        return reply.code(200).send(resultado);
      } catch (error) {
        const codigo = codigoDeError(error);
        if (!codigo) throw error;
        return reply.code(codigo).send({ error: mensajeDeError(error) });
      }
    },
  );

  app.post<{
    Params: { id: string };
    Body: {
      autorizadoPor: string;
      agregar?: { idProducto: string; cantidad: number; nota?: string }[];
      quitar?: string[];
      cambiarCantidad?: { itemId: string; cantidad: number }[];
    };
  }>('/pedidos/:id/modificar', async (request, reply) => {
    try {
      await exigirPermiso(request, 'tomar_pedido');
      const { autorizadoPor, agregar, quitar, cambiarCantidad } = request.body;
      const resultado = await modificarPedido(pool, {
        sedeId: request.sedeId,
        pedidoId: request.params.id,
        idUsuario: request.idUsuario,
        autorizadoPor,
        agregar,
        quitar,
        cambiarCantidad,
      });
      return reply.code(200).send(resultado);
    } catch (error) {
      const codigo = codigoDeError(error);
      if (!codigo) throw error;
      return reply.code(codigo).send({ error: mensajeDeError(error) });
    }
  });

  app.post<{ Params: { id: string }; Body: { motivo: string; autorizadoPorEncargado?: string } }>(
    '/pedidos/:id/cancelar',
    async (request, reply) => {
      try {
        await exigirPermiso(request, 'tomar_pedido');
        const { motivo, autorizadoPorEncargado } = request.body;
        await cancelarPedido(pool, {
          sedeId: request.sedeId,
          pedidoId: request.params.id,
          motivo,
          idUsuario: request.idUsuario,
          autorizadoPorEncargado,
        });
        return reply.code(204).send();
      } catch (error) {
        const codigo = codigoDeError(error);
        if (!codigo) throw error;
        return reply.code(codigo).send({ error: mensajeDeError(error) });
      }
    },
  );

  return app;
}
