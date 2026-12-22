'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { listarUsuarios } from '../../lib/api';
import { elegirUsuario } from '../../lib/sesion';

export default function QuienSoyPagina(): React.ReactElement {
  const router = useRouter();
  const [usuarios, setUsuarios] = useState<{ id: string; alias: string }[]>([]);

  useEffect(() => {
    listarUsuarios().then(setUsuarios);
  }, []);

  function elegir(idUsuario: string): void {
    elegirUsuario(idUsuario);
    router.push('/');
  }

  return (
    <main style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 32 }}>
      <h1 style={{ fontSize: 40, margin: 0 }}>¿Quién eres?</h1>
      <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', justifyContent: 'center', maxWidth: 800 }}>
        {usuarios.map((usuario) => (
          <button
            key={usuario.id}
            onClick={() => elegir(usuario.id)}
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
            {usuario.alias}
          </button>
        ))}
      </div>
    </main>
  );
}
