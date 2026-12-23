import { obtenerSedeId, obtenerUsuarioElegido, obtenerTerminalId } from './sesion';

const BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:3001';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** La petición nunca llegó a tener respuesta (sin conexión, DNS, etc.) — distinto de un error de dominio real. */
export class ErrorDeRed extends Error {}

async function apiFetch(ruta: string, opciones: RequestInit = {}): Promise<Response> {
  const headers = new Headers(opciones.headers);
  headers.set('x-sede-id', obtenerSedeId());
  const idUsuario = obtenerUsuarioElegido();
  if (idUsuario) headers.set('x-usuario-id', idUsuario);
  headers.set('x-terminal-id', obtenerTerminalId());
  if (opciones.body && !headers.has('content-type')) headers.set('content-type', 'application/json');

  let respuesta: Response;
  try {
    respuesta = await fetch(`${BASE_URL}${ruta}`, { ...opciones, headers });
  } catch {
    throw new ErrorDeRed(`sin conexión al intentar ${ruta}`);
  }
  if (!respuesta.ok) {
    const cuerpo = await respuesta.json().catch(() => ({}));
    throw new ApiError(respuesta.status, cuerpo.error ?? `error ${respuesta.status} en ${ruta}`);
  }
  return respuesta;
}

export interface ProductoResumen {
  id: string;
  codigo: number;
  nombre: string;
  precio: number;
  idCategoria: string;
  estado: 'activo' | 'oculto' | 'agotado';
}

export async function listarUsuarios(): Promise<{ id: string; alias: string }[]> {
  const respuesta = await fetch(`${BASE_URL}/usuarios`, { headers: { 'x-sede-id': obtenerSedeId() } });
  if (!respuesta.ok) throw new ApiError(respuesta.status, 'no se pudo listar usuarios');
  return respuesta.json();
}

export async function listarProductos(buscar?: string): Promise<ProductoResumen[]> {
  const query = buscar ? `?buscar=${encodeURIComponent(buscar)}` : '';
  const respuesta = await apiFetch(`/productos${query}`);
  return respuesta.json();
}

export async function editarPrecio(id: string, precio: number): Promise<void> {
  await apiFetch(`/productos/${id}`, { method: 'PATCH', body: JSON.stringify({ precio }) });
}

export interface EstacionResumen {
  id: string;
  nombre: string;
  umbralAmarilloSegundos: number;
  umbralRojoSegundos: number;
}

export interface ItemCocinaResumen {
  id: string;
  idPedido: string;
  nombre: string;
  cantidad: number;
  estado: 'nuevo' | 'en_preparacion' | 'listo' | 'retirado';
  creadoEn: string;
}

export async function listarEstaciones(): Promise<EstacionResumen[]> {
  const respuesta = await apiFetch('/cocina/estaciones');
  return respuesta.json();
}

export async function listarItemsDeEstacion(idEstacion: string): Promise<ItemCocinaResumen[]> {
  const respuesta = await apiFetch(`/cocina/estaciones/${idEstacion}/items`);
  return respuesta.json();
}

export async function tomarItem(idItem: string): Promise<void> {
  await apiFetch(`/cocina/items/${idItem}/tomar`, { method: 'POST', body: '{}' });
}

export async function marcarListo(idItem: string, pin: string): Promise<void> {
  await apiFetch(`/cocina/items/${idItem}/listo`, { method: 'POST', body: JSON.stringify({ pin }) });
}

export interface MotivoIncidenciaResumen {
  id: string;
  texto: string;
}

export async function listarMotivosIncidencia(): Promise<MotivoIncidenciaResumen[]> {
  const respuesta = await apiFetch('/cocina/motivos');
  return respuesta.json();
}

export async function devolverItem(idItem: string, idMotivo: string): Promise<void> {
  await apiFetch(`/cocina/items/${idItem}/devolver`, { method: 'POST', body: JSON.stringify({ idMotivo }) });
}

export async function marcarAgotado(id: string): Promise<void> {
  await apiFetch(`/productos/${id}/agotado`, { method: 'POST', body: JSON.stringify({}) });
}

export async function reponerProducto(id: string): Promise<void> {
  await apiFetch(`/productos/${id}/reponer`, { method: 'POST', body: JSON.stringify({}) });
}

export type Canal = 'salon' | 'llevar' | 'delivery';

export interface DatosNuevoPedido {
  canal: Canal;
  claveIdempotencia: string;
  mesa?: string;
  direccion?: string;
  zona?: string;
  telefono?: string;
}

export async function crearPedido(datos: DatosNuevoPedido): Promise<{ id: string; numero: number }> {
  const respuesta = await apiFetch('/pedidos', { method: 'POST', body: JSON.stringify(datos) });
  return respuesta.json();
}

export async function agregarItemAPedido(
  pedidoId: string,
  datos: { idProducto: string; cantidad: number; nota?: string },
): Promise<{ id: string }> {
  const respuesta = await apiFetch(`/pedidos/${pedidoId}/items`, { method: 'POST', body: JSON.stringify(datos) });
  return respuesta.json();
}

export async function confirmarPedido(pedidoId: string): Promise<{ subtotal: number; descuento: number; total: number }> {
  const respuesta = await apiFetch(`/pedidos/${pedidoId}/confirmar`, { method: 'POST', body: JSON.stringify({ motivo: 'ordenar' }) });
  return respuesta.json();
}

export async function modificarPedido(
  pedidoId: string,
  datos: { autorizadoPor: string; agregar?: { idProducto: string; cantidad: number }[] },
): Promise<{ totalNuevo: number }> {
  const respuesta = await apiFetch(`/pedidos/${pedidoId}/modificar`, { method: 'POST', body: JSON.stringify(datos) });
  return respuesta.json();
}

export async function cancelarPedido(pedidoId: string, datos: { motivo: string; autorizadoPorEncargado?: string }): Promise<void> {
  await apiFetch(`/pedidos/${pedidoId}/cancelar`, { method: 'POST', body: JSON.stringify(datos) });
}
