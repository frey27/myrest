'use client';

import { useEffect, useRef, useState } from 'react';
import { useParams } from 'next/navigation';
import { listarEstaciones, listarItemsDeEstacion, type EstacionResumen, type ItemCocinaResumen } from '../../../lib/api';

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
  const idsConocidosRef = useRef<Set<string> | null>(null);

  useEffect(() => {
    listarEstaciones().then((estaciones) => setEstacion(estaciones.find((e) => e.id === idEstacion) ?? null));
  }, [idEstacion]);

  useEffect(() => {
    let cancelado = false;

    async function refrescar(): Promise<void> {
      const actuales = await listarItemsDeEstacion(idEstacion);
      if (cancelado) return;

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

    void refrescar();
    const intervalo = window.setInterval(() => void refrescar(), 3000);
    return () => {
      cancelado = true;
      window.clearInterval(intervalo);
    };
  }, [idEstacion]);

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
              style={{
                background: FONDO_POR_COLOR[color],
                borderRadius: 12,
                padding: 20,
                color: '#fff',
                opacity: item.estado === 'listo' ? 0.5 : 1,
              }}
            >
              <p style={{ margin: 0, fontSize: 22, fontWeight: 700 }}>
                {item.nombre} × {item.cantidad}
              </p>
              <p style={{ margin: '8px 0 0', fontSize: 14 }}>{item.estado}</p>
            </div>
          );
        })}
      </div>
    </main>
  );
}
