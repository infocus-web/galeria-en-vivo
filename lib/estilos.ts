/**
 * Estilo «editorial» del portfolio (secciones negro / blanco hueso alternadas, titulares serif en mayúsculas).
 * Se activa por estudio para no cambiar los portfolios de los demás fotógrafos.
 */
export type Antes = { antes: string; despues: string; titulo?: string };

export type EstiloEditorial = {
  /** Foto propia para «Sobre mí» (ruta en /public). Sin foto, la sección va solo con texto. */
  fotoSobreMi?: string;
  /** Firma manuscrita debajo de la bio (texto). */
  firma?: string;
  /** Muestra la página /editor y su sección en la portada. */
  editor?: {
    nombre: string;
    bajada: string;
    /** Foto de fondo de la portada del editor y de su banda en la portada (ruta en /public). */
    fondo?: string;
    /** Misma foto más chica (1280 px), para celulares. */
    fondoChico?: string;
    /** Fotos que se van turnando de fondo en la portada del editor (la primera es la que carga primero). */
    fondos?: { src: string; chico?: string; pos?: string; brillo?: number }[];
    /** Pares antes/después (rutas en /public). Sin pares, esa sección no aparece. */
    ejemplos: Antes[];
    /** Precio en texto ("$ 25.000" o "USD 29"). Sin precio, se consulta por WhatsApp. */
    precio?: string;
    /** Videos (link de YouTube o ruta de un .mp4 en /public). Sin videos, esa sección no aparece. */
    videos?: { titulo: string; url: string; poster?: string }[];
    /** Video de presentación debajo de la portada (con controles y su imagen de tapa). */
    promo?: { video: string; poster: string; titulo: string };
    /** Venta con Mercado Pago (suscripción mensual con prueba gratis). Sin esto, el botón lleva a WhatsApp. */
    venta?: { precio: number; diasPrueba: number };
    /** Si es suscripción, cada cuánto se paga ("por mes"). Sin período, es un solo pago. */
    periodo?: string;
  };
};

export const ESTILOS: Record<string, EstiloEditorial> = {
  'infocus-producciones': {
    firma: 'Pablo Alderete',
    editor: {
      nombre: 'After RAW',
      bajada: 'Selecciona y edita sesiones completas en Lightroom en minutos, con un look parejo en todas las fotos.',
      fondo: '/portfolio/pablo-alderete/after-raw-hero-2560.jpg',
      fondoChico: '/portfolio/pablo-alderete/after-raw-hero-1280.jpg',
      fondos: [
        { src: '/portfolio/pablo-alderete/after-raw-hero-2560.jpg', chico: '/portfolio/pablo-alderete/after-raw-hero-1280.jpg', pos: '65% 45%', brillo: 0.8 },
        { src: '/portfolio/pablo-alderete/after-raw-hero-2-2560.jpg', chico: '/portfolio/pablo-alderete/after-raw-hero-2-1280.jpg', pos: '62% 40%', brillo: 0.82 },
        { src: '/portfolio/pablo-alderete/after-raw-hero-3-2560.jpg', chico: '/portfolio/pablo-alderete/after-raw-hero-3-1280.jpg', pos: '60% 40%', brillo: 0.8 },
        { src: '/portfolio/pablo-alderete/after-raw-hero-4-2560.jpg', chico: '/portfolio/pablo-alderete/after-raw-hero-4-1280.jpg', pos: '50% 55%', brillo: 0.9 },
        { src: '/portfolio/pablo-alderete/after-raw-hero-5-2560.jpg', chico: '/portfolio/pablo-alderete/after-raw-hero-5-1280.jpg', pos: '45% 45%', brillo: 0.82 },
        { src: '/portfolio/pablo-alderete/after-raw-hero-6-2560.jpg', chico: '/portfolio/pablo-alderete/after-raw-hero-6-1280.jpg', pos: '55% 45%', brillo: 0.78 },
      ],
      ejemplos: [],
      promo: { video: '/after-raw/promo/after-raw-promo.mp4', poster: '/after-raw/promo/after-raw-promo.jpg', titulo: 'After RAW en un minuto' },
      videos: [
        { titulo: 'After RAW de principio a fin: instalación y uso en Lightroom', url: '/videos/after-raw-completo.mp4', poster: '/videos/after-raw-completo.jpg' },
      ],
      precio: '$ 25.000',
      periodo: 'por mes',
      venta: { precio: 25000, diasPrueba: 30 },
    },
  },
};

export const estiloDe = (slug: string): EstiloEditorial | null => ESTILOS[slug] ?? null;
