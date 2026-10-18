import type { Metadata, Viewport } from 'next';
import './globals.css';
import './plataforma.css';
import './ui.css';
import BotonNoche from '@/components/BotonNoche';

export const metadata: Metadata = {
  title: 'Galería en vivo',
  description: 'Las fotos del evento, en tiempo real',
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#0e0d0c',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,400;0,500;1,400&family=Inter:wght@400;500;600&family=Figtree:wght@400;500;600;700&family=Geist+Mono:wght@400;500&display=swap"
        />
        {/* Modo noche de la plataforma: se aplica antes de pintar para que no parpadee */}
        <script dangerouslySetInnerHTML={{ __html: "try{if(localStorage.getItem('modo')==='noche')document.documentElement.dataset.modo='noche'}catch(e){}" }} />
        {process.env.NEXT_PUBLIC_SUPABASE_URL && (
          <link rel="preconnect" href={process.env.NEXT_PUBLIC_SUPABASE_URL} crossOrigin="" />
        )}
      </head>
      <body>
        {children}
        <BotonNoche />
      </body>
    </html>
  );
}
