import { obtenerSedeId, obtenerUsuarioElegido } from './sesion';

const BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:3001';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

async function apiFetch(ruta: string, opciones: RequestInit = {}): Promise<Response> {
  const headers = new Headers(opciones.headers);
  headers.set('x-sede-id', obtenerSedeId());
  const idUsuario = obtenerUsuarioElegido();
  if (idUsuario) headers.set('x-usuario-id', idUsuario);
  if (opciones.body && !headers.has('content-type')) headers.set('content-type', 'application/json');

  const respuesta = await fetch(`${BASE_URL}${ruta}`, { ...opciones, headers });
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

export async function marcarAgotado(id: string): Promise<void> {
  await apiFetch(`/productos/${id}/agotado`, { method: 'POST', body: JSON.stringify({}) });
}

export async function reponerProducto(id: string): Promise<void> {
  await apiFetch(`/productos/${id}/reponer`, { method: 'POST', body: JSON.stringify({}) });
}
