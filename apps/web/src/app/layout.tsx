import type { Metadata, Viewport } from 'next';
import { RegistrarServiceWorker } from './registrar-service-worker';
import { Navegacion } from './navegacion';
import './globals.css';

export const metadata: Metadata = {
  title: 'MyRest',
  description: 'POS + CRM para restaurantes',
  manifest: '/manifest.json',
  icons: {
    icon: '/icons/icon-192.png',
    apple: '/icons/icon-192.png',
  },
};

export const viewport: Viewport = {
  themeColor: '#0c0c0d',
};

export default function RaizLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Bebas+Neue&family=Inter:wght@400;500;600;700&display=swap" />
      </head>
      <body>
        <Navegacion />
        {children}
        <RegistrarServiceWorker />
      </body>
    </html>
  );
}
