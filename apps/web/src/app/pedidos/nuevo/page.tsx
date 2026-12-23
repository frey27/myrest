'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  listarProductos,
  crearPedido,
  agregarItemAPedido,
  confirmarPedido,
  ErrorDeRed,
  ApiError,
  type ProductoResumen,
  type Canal,
} from '../../../lib/api';
import { obtenerUsuarioElegido } from '../../../lib/sesion';

function formatearSoles(precioEnCentimos: number): string {
  return `S/ ${(precioEnCentimos / 100).toFixed(2)}`;
}

interface ItemDeBorrador {
  idProducto: string;
  nombre: string;
  precio: number;
  cantidad: number;
}

type EstadoEnvio = 'armando' | 'enviando' | 'pendiente_conexion' | 'error' | 'enviado';

export default function TomaDePedidosPagina(): React.ReactElement | null {
  const router = useRouter();
  const [listo, setListo] = useState(false);
  const [productos, setProductos] = useState<ProductoResumen[]>([]);
  const [buscar, setBuscar] = useState('');
  const [canal, setCanal] = useState<Canal>('salon');
  const [mesa, setMesa] = useState('');
  const [direccion, setDireccion] = useState('');
  const [zona, setZona] = useState('');
  const [telefono, setTelefono] = useState('');
  const [items, setItems] = useState<ItemDeBorrador[]>([]);
  const [estadoEnvio, setEstadoEnvio] = useState<EstadoEnvio>('armando');
  const [mensajeError, setMensajeError] = useState('');
  const [totalConfirmado, setTotalConfirmado] = useState<number | null>(null);

  const claveIdempotenciaRef = useRef(crypto.randomUUID());
  const pedidoIdRef = useRef<string | null>(null);
  const itemsConfirmadosRef = useRef<Set<string>>(new Set());
  const enviandoRef = useRef(false);

  useEffect(() => {
    if (!obtenerUsuarioElegido()) {
      router.push('/quien-soy');
      return;
    }
    setListo(true);
  }, [router]);

  useEffect(() => {
    if (listo) void listarProductos(buscar || undefined).then(setProductos);
  }, [listo, buscar]);

  function agregarAlBorrador(producto: ProductoResumen): void {
    setItems((actuales) => {
      const existente = actuales.find((i) => i.idProducto === producto.id);
      if (existente) {
        return actuales.map((i) => (i.idProducto === producto.id ? { ...i, cantidad: i.cantidad + 1 } : i));
      }
      return [...actuales, { idProducto: producto.id, nombre: producto.nombre, precio: producto.precio, cantidad: 1 }];
    });
  }

  function cambiarCantidad(idProducto: string, delta: number): void {
    setItems((actuales) =>
      actuales.map((i) => (i.idProducto === idProducto ? { ...i, cantidad: Math.max(1, i.cantidad + delta) } : i)).filter((i) => i.cantidad > 0),
    );
  }

  const totalBorrador = items.reduce((suma, i) => suma + i.precio * i.cantidad, 0);
  // Una vez que crearPedido ya se disparó, cambiar canal/mesa/dirección no
  // tiene ningún efecto en el pedido ya creado — se bloquean los campos
  // para que no parezca que sí lo tiene (hallazgo de seguridad: estado
  // obsoleto al reintentar).
  const borradorBloqueado = estadoEnvio !== 'armando';

  async function enviarACocina(): Promise<void> {
    // Un clic manual y el reintento automático al reconectar pueden
    // dispararse casi a la vez (hallazgo de seguridad: dos envíos
    // concurrentes) — esta bandera deja que solo uno esté en curso.
    if (enviandoRef.current) return;
    enviandoRef.current = true;
    setEstadoEnvio('enviando');
    try {
      if (!pedidoIdRef.current) {
        const creado = await crearPedido({
          canal,
          claveIdempotencia: claveIdempotenciaRef.current,
          mesa: canal === 'salon' ? mesa || undefined : undefined,
          direccion: canal === 'delivery' ? direccion : undefined,
          zona: canal === 'delivery' ? zona : undefined,
          telefono: canal === 'delivery' ? telefono : undefined,
        });
        pedidoIdRef.current = creado.id;
      }

      for (const item of items) {
        if (itemsConfirmadosRef.current.has(item.idProducto)) continue;
        await agregarItemAPedido(pedidoIdRef.current, { idProducto: item.idProducto, cantidad: item.cantidad });
        itemsConfirmadosRef.current.add(item.idProducto);
      }

      const resultado = await confirmarPedido(pedidoIdRef.current);
      setTotalConfirmado(resultado.total);
      setEstadoEnvio('enviado');
    } catch (error) {
      if (error instanceof ErrorDeRed) {
        setEstadoEnvio('pendiente_conexion');
      } else {
        setMensajeError(error instanceof ApiError ? error.message : 'no se pudo enviar el pedido');
        setEstadoEnvio('error');
      }
    } finally {
      enviandoRef.current = false;
    }
  }

  useEffect(() => {
    function alReconectar(): void {
      if (estadoEnvio === 'pendiente_conexion') void enviarACocina();
    }
    window.addEventListener('online', alReconectar);
    return () => window.removeEventListener('online', alReconectar);
  }, [estadoEnvio]);

  function empezarPedidoNuevo(): void {
    claveIdempotenciaRef.current = crypto.randomUUID();
    pedidoIdRef.current = null;
    itemsConfirmadosRef.current = new Set();
    setItems([]);
    setMesa('');
    setDireccion('');
    setZona('');
    setTelefono('');
    setTotalConfirmado(null);
    setEstadoEnvio('armando');
  }

  if (!listo) return null;

  if (estadoEnvio === 'enviado') {
    return (
      <main style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 24 }}>
        <h1 style={{ fontSize: 32 }}>Pedido enviado a cocina</h1>
        <p style={{ fontSize: 48, fontFamily: 'var(--fuente-titulos)', color: 'var(--color-acento)' }}>{formatearSoles(totalConfirmado ?? 0)}</p>
        <button
          onClick={empezarPedidoNuevo}
          style={{ background: 'var(--color-acento)', color: '#000', border: 'none', borderRadius: 12, padding: '16px 32px', fontSize: 18, minHeight: 56, cursor: 'pointer' }}
        >
          Nuevo pedido
        </button>
      </main>
    );
  }

  return (
    <main style={{ minHeight: '100vh', padding: 24, display: 'flex', gap: 24, maxWidth: 1280, margin: '0 auto' }}>
      <section style={{ flex: '0 0 65%', display: 'flex', flexDirection: 'column', gap: 16 }}>
        <h1 style={{ fontSize: 28, margin: 0 }}>Nuevo pedido</h1>
        <input
          type="text"
          placeholder="Buscar producto..."
          value={buscar}
          onChange={(e) => setBuscar(e.target.value)}
          style={{
            padding: '14px 18px',
            fontSize: 16,
            borderRadius: 12,
            border: '1px solid var(--color-texto-tenue)',
            background: 'var(--color-superficie)',
            color: 'var(--color-texto)',
          }}
        />
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 12 }}>
          {productos
            .filter((p) => p.estado !== 'agotado')
            .map((producto) => (
              <button
                key={producto.id}
                onClick={() => agregarAlBorrador(producto)}
                style={{
                  background: 'var(--color-superficie)',
                  border: 'none',
                  borderRadius: 14,
                  padding: 16,
                  minHeight: 72,
                  color: 'var(--color-texto)',
                  textAlign: 'left',
                  cursor: 'pointer',
                }}
              >
                <div style={{ fontSize: 15 }}>{producto.nombre}</div>
                <div style={{ fontSize: 20, fontFamily: 'var(--fuente-titulos)', color: 'var(--color-acento)' }}>
                  {formatearSoles(producto.precio)}
                </div>
              </button>
            ))}
        </div>
      </section>

      <section style={{ flex: '0 0 35%', display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div style={{ display: 'flex', gap: 8 }}>
          {(['salon', 'llevar', 'delivery'] as Canal[]).map((opcion) => (
            <button
              key={opcion}
              disabled={borradorBloqueado}
              onClick={() => setCanal(opcion)}
              style={{
                flex: 1,
                padding: '12px 8px',
                minHeight: 48,
                borderRadius: 10,
                border: canal === opcion ? '2px solid var(--color-acento)' : '1px solid var(--color-texto-tenue)',
                background: canal === opcion ? 'var(--color-superficie)' : 'none',
                color: 'var(--color-texto)',
                cursor: borradorBloqueado ? 'default' : 'pointer',
                opacity: borradorBloqueado ? 0.6 : 1,
                textTransform: 'capitalize',
              }}
            >
              {opcion}
            </button>
          ))}
        </div>

        {canal === 'salon' && (
          <input
            type="text"
            placeholder="Mesa"
            value={mesa}
            disabled={borradorBloqueado}
            onChange={(e) => setMesa(e.target.value)}
            style={{ padding: '14px 18px', fontSize: 16, borderRadius: 12, border: '1px solid var(--color-texto-tenue)', background: 'var(--color-superficie)', color: 'var(--color-texto)' }}
          />
        )}
        {canal === 'delivery' && (
          <>
            <input
              type="text"
              placeholder="Dirección"
              value={direccion}
              disabled={borradorBloqueado}
              onChange={(e) => setDireccion(e.target.value)}
              style={{ padding: '14px 18px', fontSize: 16, borderRadius: 12, border: '1px solid var(--color-texto-tenue)', background: 'var(--color-superficie)', color: 'var(--color-texto)' }}
            />
            <input
              type="text"
              placeholder="Zona"
              value={zona}
              disabled={borradorBloqueado}
              onChange={(e) => setZona(e.target.value)}
              style={{ padding: '14px 18px', fontSize: 16, borderRadius: 12, border: '1px solid var(--color-texto-tenue)', background: 'var(--color-superficie)', color: 'var(--color-texto)' }}
            />
            <input
              type="text"
              placeholder="Teléfono"
              value={telefono}
              disabled={borradorBloqueado}
              onChange={(e) => setTelefono(e.target.value)}
              style={{ padding: '14px 18px', fontSize: 16, borderRadius: 12, border: '1px solid var(--color-texto-tenue)', background: 'var(--color-superficie)', color: 'var(--color-texto)' }}
            />
          </>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, flex: 1 }}>
          {items.map((item) => (
            <div
              key={item.idProducto}
              data-testid="item-pedido"
              style={{ background: 'var(--color-superficie)', borderRadius: 12, padding: 12, display: 'flex', alignItems: 'center', gap: 8 }}
            >
              <div style={{ flex: 1 }}>
                <div>{item.nombre}</div>
                <div style={{ color: 'var(--color-texto-tenue)', fontSize: 14 }}>{formatearSoles(item.precio)}</div>
              </div>
              <button
                onClick={() => cambiarCantidad(item.idProducto, -1)}
                style={{ minWidth: 48, minHeight: 48, borderRadius: 8, border: '1px solid var(--color-texto-tenue)', background: 'none', color: 'var(--color-texto)', fontSize: 18, cursor: 'pointer' }}
              >
                −
              </button>
              <span style={{ minWidth: 24, textAlign: 'center' }}>{item.cantidad}</span>
              <button
                onClick={() => cambiarCantidad(item.idProducto, 1)}
                style={{ minWidth: 48, minHeight: 48, borderRadius: 8, border: '1px solid var(--color-texto-tenue)', background: 'none', color: 'var(--color-texto)', fontSize: 18, cursor: 'pointer' }}
              >
                +
              </button>
            </div>
          ))}
        </div>

        <div style={{ fontSize: 32, fontFamily: 'var(--fuente-titulos)', textAlign: 'right' }}>{formatearSoles(totalBorrador)}</div>

        {estadoEnvio === 'pendiente_conexion' && (
          <p style={{ color: '#FACC15' }}>Sin conexión — reintentará solo al recuperarla.</p>
        )}
        {estadoEnvio === 'error' && <p style={{ color: '#F87171' }}>{mensajeError}</p>}

        <button
          disabled={items.length === 0 || estadoEnvio === 'enviando'}
          onClick={() => void enviarACocina()}
          style={{
            background: '#25D366',
            color: '#000',
            border: 'none',
            borderRadius: 12,
            padding: '16px',
            minHeight: 56,
            fontSize: 18,
            cursor: items.length === 0 ? 'default' : 'pointer',
            opacity: items.length === 0 ? 0.5 : 1,
          }}
        >
          {estadoEnvio === 'enviando' || estadoEnvio === 'pendiente_conexion' ? 'Enviando…' : 'Enviar a cocina'}
        </button>
      </section>
    </main>
  );
}
