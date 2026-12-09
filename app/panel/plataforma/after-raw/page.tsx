import { redirect } from 'next/navigation';
import { DOMINIOS_EDITOR } from '@/lib/dominios';

/** El admin de After RAW vive en su propio dominio. */
export default function AfterRaw() {
  const dominio = Object.keys(DOMINIOS_EDITOR)[0];
  redirect(dominio ? `https://${dominio}/admin` : '/panel/plataforma');
}
