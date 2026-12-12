import Barra from '../../Barra';
import { rutaComunidad } from '@/lib/comunidad';
import { salirComunidad } from './acciones';

/** Barra de arriba de la comunidad, con el ingreso o la salida según haya sesión. */
export default function Cabecera({ base, nombre, conectado }: { base: string; nombre: string; conectado: boolean }) {
  const c = rutaComunidad(base);
  return (
    <Barra>
      <a href={base ? `${base}/editor` : '/'} className="pf-logo pf-ar-logo">
        <img src="/after-raw/simbolo-96.png" alt="" width={32} height={32} />
        After RAW
      </a>
      <nav aria-label="Secciones">
        <a href={c}>Comunidad</a>
        <a href={`${base}/editor/estilos`.replace(/^\/editor/, '')}>Estilos</a>
        <a href={`${c}/publicar`}>Publicar</a>
        {conectado ? (
          <form action={salirComunidad} className="pf-cm-salir">
            <input type="hidden" name="base" value={base} />
            <button title={`Conectado como ${nombre}`}>Salir</button>
          </form>
        ) : (
          <a href={`${c}/entrar`}>Entrar</a>
        )}
      </nav>
    </Barra>
  );
}
