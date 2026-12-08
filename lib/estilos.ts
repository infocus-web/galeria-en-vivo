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
    /** Pares antes/después (rutas en /public). Sin pares, esa sección no aparece. */
    ejemplos: Antes[];
    /** Precio en texto ("$ 25.000" o "USD 29"). Sin precio, se consulta por WhatsApp. */
    precio?: string;
  };
};

export const ESTILOS: Record<string, EstiloEditorial> = {
  'infocus-producciones': {
    firma: 'Pablo Alderete',
    editor: {
      nombre: 'Editor para Lightroom',
      bajada: 'El mismo estilo que ves en mis fotos, aplicado a las tuyas en minutos.',
      ejemplos: [],
    },
  },
};

export const estiloDe = (slug: string): EstiloEditorial | null => ESTILOS[slug] ?? null;
