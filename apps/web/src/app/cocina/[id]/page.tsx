'use client';

import { useEffect, useRef, useState } from 'react';
import { useParams } from 'next/navigation';
import {
  listarEstaciones,
  listarItemsDeEstacion,
  tomarItem,
  marcarListo,
  listarMotivosIncidencia,
  devolverItem,
  ApiError,
  type EstacionResumen,
  type ItemCocinaResumen,
  type MotivoIncidenciaResumen,
} from '../../../lib/api';

function reproducirAviso(): void {
  // Beep generado en el momento (sin archivo de audio): un tono corto basta
  // para avisar que llegó un ítem nuevo, sin agregar un asset nuevo.
  const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const contexto = new Ctx();
  const oscilador = contexto.createOscillator();
  oscilador.frequency.value = 880;
  oscilador.connect(contexto.destination);
  oscilador.start();
  oscilador.stop(contexto.currentTime + 0.2);
  oscilador.onended = () => void contexto.close();
}

type Color = 'verde' | 'amarillo' | 'rojo';

function colorPorTiempo(creadoEn: string, umbralAmarillo: number, umbralRojo: number): Color {
  const segundos = (Date.now() - new Date(creadoEn).getTime()) / 1000;
  if (segundos >= umbralRojo) return 'rojo';
  if (segundos >= umbralAmarillo) return 'amarillo';
  return 'verde';
}

const FONDO_POR_COLOR: Record<Color, string> = { verde: '#16A34A', amarillo: '#CA8A04', rojo: '#DC2626' };

export default function PantallaDeEstacionPagina(): React.ReactElement | null {
  const params = useParams<{ id: string }>();
  const idEstacion = params.id;
  const [estacion, setEstacion] = useState<EstacionResumen | null>(null);
  const [items, setItems] = useState<ItemCocinaResumen[]>([]);
  const [motivos, setMotivos] = useState<MotivoIncidenciaResumen[]>([]);
  const [pines, setPines] = useState<Record<string, string>>({});
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [devolviendo, setDevolviendo] = useState<Record<string, string>>({});
  const idsConocidosRef = useRef<Set<string> | null>(null);

  useEffect(() => {
    listarEstaciones().then((estaciones) => setEstacion(estaciones.find((e) => e.id === idEstacion) ?? null));
    listarMotivosIncidencia().then(setMotivos);
  }, [idEstacion]);

  async function refrescar(): Promise<void> {
    const actuales = await listarItemsDeEstacion(idEstacion);

    // Primera carga (reconexión incluida): establece el punto de partida
    // sin sonar por ítems que ya estaban ahí.
    if (idsConocidosRef.current === null) {
      idsConocidosRef.current = new Set(actuales.map((i) => i.id));
    } else {
      const hayNuevo = actuales.some((i) => !idsConocidosRef.current!.has(i.id));
      if (hayNuevo) reproducirAviso();
      idsConocidosRef.current = new Set(actuales.map((i) => i.id));
    }

    setItems(actuales);
  }

  useEffect(() => {
    let cancelado = false;
    async function ciclo(): Promise<void> {
      if (!cancelado) await refrescar();
    }
    void ciclo();
    const intervalo = window.setInterval(() => void ciclo(), 3000);
    return () => {
      cancelado = true;
      window.clearInterval(intervalo);
    };
  }, [idEstacion]);

  async function tomar(idItem: string): Promise<void> {
    await tomarItem(idItem);
    await refrescar();
  }

  async function marcarComoListo(idItem: string): Promise<void> {
    try {
      await marcarListo(idItem, pines[idItem] ?? '');
      setErrores((actuales) => ({ ...actuales, [idItem]: '' }));
      setPines((actuales) => ({ ...actuales, [idItem]: '' }));
      await refrescar();
    } catch (error) {
      setErrores((actuales) => ({ ...actuales, [idItem]: error instanceof ApiError ? error.message : 'no se pudo marcar listo' }));
    }
  }

  async function devolver(idItem: string): Promise<void> {
    const idMotivo = devolviendo[idItem];
    if (!idMotivo) return;
    await devolverItem(idItem, idMotivo);
    setDevolviendo((actuales) => ({ ...actuales, [idItem]: '' }));
    await refrescar();
  }

  if (!estacion) return null;

  return (
    <main style={{ minHeight: '100vh', padding: 24 }}>
      <h1 style={{ fontSize: 32, marginBottom: 24 }}>{estacion.nombre}</h1>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 16 }}>
        {items.map((item) => {
          const color = colorPorTiempo(item.creadoEn, estacion.umbralAmarilloSegundos, estacion.umbralRojoSegundos);
          return (
            <div
              key={item.id}
              data-testid="item-cocina"
              data-estado={item.estado}
              style={{
                background: FONDO_POR_COLOR[color],
                borderRadius: 12,
                padding: 20,
                color: '#fff',
                opacity: item.estado === 'listo' || item.estado === 'retirado' ? 0.5 : 1,
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
              }}
            >
              <p style={{ margin: 0, fontSize: 22, fontWeight: 700 }}>
                {item.nombre} × {item.cantidad}
              </p>
              <p style={{ margin: 0, fontSize: 14 }}>{item.estado}</p>

              {item.estado === 'nuevo' && (
                <button
                  onClick={() => void tomar(item.id)}
                  style={{ background: 'rgba(0,0,0,0.25)', border: 'none', color: '#fff', borderRadius: 8, padding: '10px 14px', minHeight: 44, cursor: 'pointer' }}
                >
                  Tomar
                </button>
              )}

              {item.estado === 'en_preparacion' && (
                <>
                  <input
                    type="password"
                    inputMode="numeric"
                    placeholder="PIN"
                    value={pines[item.id] ?? ''}
                    onChange={(e) => setPines((actuales) => ({ ...actuales, [item.id]: e.target.value }))}
                    style={{ padding: '10px 12px', borderRadius: 8, border: 'none', fontSize: 16 }}
                  />
                  {errores[item.id] && <p style={{ margin: 0, fontSize: 13, color: '#1a1a1a', background: '#fff', borderRadius: 6, padding: 6 }}>{errores[item.id]}</p>}
                  <button
                    onClick={() => void marcarComoListo(item.id)}
                    style={{ background: 'rgba(0,0,0,0.25)', border: 'none', color: '#fff', borderRadius: 8, padding: '10px 14px', minHeight: 44, cursor: 'pointer' }}
                  >
                    Marcar listo
                  </button>
                </>
              )}

              {item.estado === 'listo' && (
                <>
                  <select
                    value={devolviendo[item.id] ?? ''}
                    onChange={(e) => setDevolviendo((actuales) => ({ ...actuales, [item.id]: e.target.value }))}
                    style={{ padding: '10px 12px', borderRadius: 8, border: 'none', fontSize: 14 }}
                  >
                    <option value="">Motivo de devolución...</option>
                    {motivos.map((motivo) => (
                      <option key={motivo.id} value={motivo.id}>
                        {motivo.texto}
                      </option>
                    ))}
                  </select>
                  <button
                    disabled={!devolviendo[item.id]}
                    onClick={() => void devolver(item.id)}
                    style={{ background: 'rgba(0,0,0,0.25)', border: 'none', color: '#fff', borderRadius: 8, padding: '10px 14px', minHeight: 44, cursor: 'pointer' }}
                  >
                    Devolver
                  </button>
                </>
              )}
            </div>
          );
        })}
      </div>
    </main>
  );
}
