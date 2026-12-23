'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const ENLACES = [
  { href: '/', texto: 'Carta' },
  { href: '/pedidos/nuevo', texto: 'Nuevo pedido' },
];

export function Navegacion(): React.ReactElement | null {
  const pathname = usePathname();
  if (pathname === '/quien-soy' || pathname.startsWith('/cocina')) return null;

  return (
    <nav style={{ display: 'flex', gap: 8, padding: '16px 24px 0' }}>
      {ENLACES.map((enlace) => (
        <Link
          key={enlace.href}
          href={enlace.href}
          style={{
            color: pathname === enlace.href ? 'var(--color-acento)' : 'var(--color-texto-tenue)',
            textDecoration: 'none',
            fontSize: 16,
            fontWeight: 600,
            padding: '8px 4px',
          }}
        >
          {enlace.texto}
        </Link>
      ))}
    </nav>
  );
}
