'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { listarProductos, editarPrecio, marcarAgotado, reponerProducto, type ProductoResumen } from '../lib/api';
import { obtenerUsuarioElegido } from '../lib/sesion';

function formatearSoles(precioEnCentimos: number): string {
  return `S/ ${(precioEnCentimos / 100).toFixed(2)}`;
}

export default function EditorDeCartaPagina(): React.ReactElement | null {
  const router = useRouter();
  const [listo, setListo] = useState(false);
  const [productos, setProductos] = useState<ProductoResumen[]>([]);
  const [buscar, setBuscar] = useState('');
  const [editando, setEditando] = useState<string | null>(null);
  const [precioEnEdicion, setPrecioEnEdicion] = useState('');

  useEffect(() => {
    if (!obtenerUsuarioElegido()) {
      router.push('/quien-soy');
      return;
    }
    setListo(true);
  }, [router]);

  async function recargar(filtro: string): Promise<void> {
    setProductos(await listarProductos(filtro || undefined));
  }

  useEffect(() => {
    if (listo) void recargar(buscar);
  }, [listo, buscar]);

  function empezarEdicion(producto: ProductoResumen): void {
    setEditando(producto.id);
    setPrecioEnEdicion((producto.precio / 100).toFixed(2));
  }

  async function guardarPrecio(id: string): Promise<void> {
    const precio = Math.round(Number(precioEnEdicion) * 100);
    if (Number.isFinite(precio) && precio > 0) {
      await editarPrecio(id, precio);
      await recargar(buscar);
    }
    setEditando(null);
  }

  async function alternarAgotado(producto: ProductoResumen): Promise<void> {
    if (producto.estado === 'agotado') await reponerProducto(producto.id);
    else await marcarAgotado(producto.id);
    await recargar(buscar);
  }

  if (!listo) return null;

  return (
    <main style={{ minHeight: '100vh', padding: 24, maxWidth: 1280, margin: '0 auto' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 24 }}>
        <h1 style={{ fontSize: 36, margin: 0 }}>Carta</h1>
        <input
          type="text"
          placeholder="Buscar producto..."
          value={buscar}
          onChange={(e) => setBuscar(e.target.value)}
          style={{
            flex: 1,
            maxWidth: 400,
            padding: '14px 18px',
            fontSize: 16,
            borderRadius: 12,
            border: '1px solid var(--color-texto-tenue)',
            background: 'var(--color-superficie)',
            color: 'var(--color-texto)',
          }}
        />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 16 }}>
        {productos.map((producto) => (
          <div
            key={producto.id}
            data-testid="producto-card"
            style={{ background: 'var(--color-superficie)', borderRadius: 16, padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}
          >
            <div style={{ fontSize: 18 }}>{producto.nombre}</div>

            {editando === producto.id ? (
              <input
                autoFocus
                type="number"
                step="0.10"
                value={precioEnEdicion}
                onChange={(e) => setPrecioEnEdicion(e.target.value)}
                onBlur={() => void guardarPrecio(producto.id)}
                onKeyDown={(e) => e.key === 'Enter' && void guardarPrecio(producto.id)}
                style={{ fontSize: 28, fontFamily: 'var(--fuente-titulos)', padding: 8, borderRadius: 8, width: '100%' }}
              />
            ) : (
              <button
                onClick={() => empezarEdicion(producto)}
                style={{
                  fontSize: 32,
                  fontFamily: 'var(--fuente-titulos)',
                  color: 'var(--color-acento)',
                  background: 'none',
                  border: 'none',
                  textAlign: 'left',
                  padding: '8px 0',
                  minHeight: 48,
                  cursor: 'pointer',
                }}
              >
                {formatearSoles(producto.precio)}
              </button>
            )}

            <span style={{ fontSize: 14, color: producto.estado === 'agotado' ? '#F87171' : '#4ADE80' }}>
              {producto.estado === 'agotado' ? 'Agotado' : 'Activo'}
            </span>

            <button
              onClick={() => void alternarAgotado(producto)}
              style={{
                border: '1px solid var(--color-texto-tenue)',
                background: 'none',
                color: 'var(--color-texto)',
                borderRadius: 10,
                padding: '12px 16px',
                minHeight: 48,
                fontSize: 14,
                cursor: 'pointer',
              }}
            >
              {producto.estado === 'agotado' ? 'Reactivar' : 'Marcar agotado'}
            </button>
          </div>
        ))}
      </div>
    </main>
  );
}
