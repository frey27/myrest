'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { listarEstaciones, type EstacionResumen } from '../../lib/api';
import { elegirEstacion } from '../../lib/sesion';

export default function CocinaPagina(): React.ReactElement {
  const router = useRouter();
  const [estaciones, setEstaciones] = useState<EstacionResumen[]>([]);

  useEffect(() => {
    listarEstaciones().then(setEstaciones);
  }, []);

  function elegir(idEstacion: string): void {
    elegirEstacion(idEstacion);
    router.push(`/cocina/${idEstacion}`);
  }

  return (
    <main style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 32 }}>
      <h1 style={{ fontSize: 40, margin: 0 }}>¿Qué estación eres?</h1>
      <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', justifyContent: 'center', maxWidth: 800 }}>
        {estaciones.map((estacion) => (
          <button
            key={estacion.id}
            onClick={() => elegir(estacion.id)}
            style={{
              background: 'var(--color-superficie)',
              border: '2px solid var(--color-acento)',
              color: 'var(--color-texto)',
              borderRadius: 16,
              padding: '24px 32px',
              fontSize: 20,
              fontFamily: 'var(--fuente-texto)',
              minWidth: 160,
              cursor: 'pointer',
            }}
          >
            {estacion.nombre}
          </button>
        ))}
      </div>
    </main>
  );
}
