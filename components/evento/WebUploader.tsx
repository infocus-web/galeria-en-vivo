'use client';

import { useCallback, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';

type Item = { key: string; name: string; status: 'espera' | 'subiendo' | 'ok' | 'repetida' | 'error'; msg?: string };

const LADO_WEB = 2560;
const LADO_MINI = 720;
const CONCURRENCIA = 3;

/**
 * Número de cámara: nombre sin extensión, en mayúsculas.
 * 21/11: a diferencia del script y la carpeta vigilada, acá NO se saca el «(1)», «(2)» del final: al subir a mano
 * una carpeta renombrada por Windows («Boda (1).jpg», «Boda (2).jpg»…) eran fotos distintas y quedaban como «ya estaba».
 */
function numeroDeCamara(fileName: string) {
  return fileName
    .replace(/\.[^.]+$/, '')
    .trim()
    .toUpperCase();
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number) {
  return new Promise<Blob>((res, rej) =>
    canvas.toBlob((b) => (b ? res(b) : rej(new Error('No se pudo procesar la imagen'))), type, quality)
  );
}

function draw(bmp: ImageBitmap, lado: number) {
  const s = Math.min(1, lado / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * s);
  c.height = Math.round(bmp.height * s);
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bmp, 0, 0, c.width, c.height);
  return c;
}

/** Achica en el navegador (2560 px + miniatura 720 px) para que la subida sea rápida. */
async function preparar(file: File) {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const web = draw(bmp, LADO_WEB);
  const mini = draw(bmp, LADO_MINI);
  bmp.close();
  const px = document.createElement('canvas');
  px.width = px.height = 1;
  const pctx = px.getContext('2d')!;
  pctx.drawImage(mini, 0, 0, 1, 1);
  const [r, g, b] = pctx.getImageData(0, 0, 1, 1).data;
  const color = `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
  const webBlob = await toBlob(web, 'image/jpeg', 0.9);
  let miniBlob = await toBlob(mini, 'image/webp', 0.74);
  if (miniBlob.type !== 'image/webp') miniBlob = await toBlob(mini, 'image/jpeg', 0.78);
  return { webBlob, miniBlob, w: web.width, h: web.height, color };
}

export default function WebUploader({ slug, total }: { slug: string; total: number }) {
  const router = useRouter();
  const [items, setItems] = useState<Item[]>([]);
  const [over, setOver] = useState(false);
  const vistos = useRef(new Set<string>());
  const cola = useRef<{ key: string; file: File; name: string }[]>([]);
  const activos = useRef(0);
  const input = useRef<HTMLInputElement>(null);
  const hechas = useRef(0);

  const set = (key: string, patch: Partial<Item>) =>
    setItems((prev) => prev.map((i) => (i.key === key ? { ...i, ...patch } : i)));

  const subir = useCallback(
    async (t: { key: string; file: File; name: string }) => {
      set(t.key, { status: 'subiendo' });
      try {
        const p = await preparar(t.file);
        const form = new FormData();
        form.set('evento', slug);
        form.set('name', t.name);
        form.set('w', String(p.w));
        form.set('h', String(p.h));
        form.set('color', p.color);
        form.set('web', p.webBlob, `${t.name}.jpg`);
        form.set('thumb', p.miniBlob, `${t.name}_t.${p.miniBlob.type === 'image/webp' ? 'webp' : 'jpg'}`);
        let res: Response | null = null;
        for (let intento = 0; intento < 4; intento++) {
          try {
            res = await fetch('/api/upload', { method: 'POST', body: form });
            if (res.ok || res.status < 500) break;
          } catch {
            /* sin señal: reintenta */
          }
          await new Promise((r) => setTimeout(r, 1500 * (intento + 1)));
        }
        const data = res ? await res.json().catch(() => ({})) : {};
        if (!res || !res.ok) throw new Error(data.error || 'No se pudo subir');
        set(t.key, data.dup ? { status: 'repetida' } : { status: 'ok' });
      } catch (e) {
        set(t.key, { status: 'error', msg: (e as Error).message });
      }
    },
    [slug]
  );

  const siguiente = useCallback(() => {
    while (activos.current < CONCURRENCIA && cola.current.length) {
      const t = cola.current.shift()!;
      activos.current++;
      subir(t).finally(() => {
        activos.current--;
        hechas.current++;
        if ((!cola.current.length && activos.current === 0) || hechas.current % 20 === 0) router.refresh();
        siguiente();
      });
    }
  }, [subir, router]);

  const agregar = (files: FileList | File[]) => {
    const nuevos: Item[] = [];
    for (const file of Array.from(files)) {
      if (!file.type.startsWith('image/')) continue;
      const name = numeroDeCamara(file.name);
      const key = `${name}-${Date.now()}-${Math.random()}`;
      if (vistos.current.has(name)) {
        nuevos.push({ key, name, status: 'repetida' });
        continue;
      }
      vistos.current.add(name);
      nuevos.push({ key, name, status: 'espera' });
      cola.current.push({ key, file, name });
    }
    setItems((prev) => [...nuevos, ...prev]);
    siguiente();
  };

  const ok = items.filter((i) => i.status === 'ok').length;
  const pend = items.filter((i) => i.status === 'espera' || i.status === 'subiendo').length;
  const rep = items.filter((i) => i.status === 'repetida').length;
  const err = items.filter((i) => i.status === 'error').length;

  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <div
        className={`drop${over ? ' over' : ''}`}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          agregar(e.dataTransfer.files);
        }}
        onClick={() => input.current?.click()}
        role="button"
        tabIndex={0}
      >
        <strong>Arrastrá las fotos acá</strong>
        <span>o hacé clic para elegirlas · podés soltar muchas a la vez</span>
        <input
          ref={input}
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={(e) => {
            if (e.target.files) agregar(e.target.files);
            e.target.value = '';
          }}
        />
      </div>
      <div className="up-total">
        <b>{total}</b> {total === 1 ? 'foto' : 'fotos'} en la galería
        {pend > 0 && <span> · subiendo {ok} de {ok + pend}</span>}
      </div>
      {pend > 0 && (
        <div className="up-bar" aria-hidden>
          <div style={{ width: `${Math.round((ok / Math.max(1, ok + pend)) * 100)}%` }} />
        </div>
      )}
      {items.length > 0 && (
        <>
          <p style={{ fontSize: 13, color: 'var(--muted)' }}>
            En esta tanda: {ok} subidas{pend ? ` · ${pend} en proceso` : ''}
            {rep ? ` · ${rep} ya estaban (no se repiten)` : ''}
            {err ? ` · ${err} con error` : ''}
          </p>
          <div className="up-list">
            {items.slice(0, 40).map((i) => (
              <div key={i.key} className={`up-row ${i.status}`}>
                <span>{i.name}</span>
                <span>
                  {i.status === 'ok' && '✓ subida'}
                  {i.status === 'subiendo' && 'subiendo…'}
                  {i.status === 'espera' && 'en espera'}
                  {i.status === 'repetida' && 'ya estaba'}
                  {i.status === 'error' && (i.msg || 'error')}
                </span>
              </div>
            ))}
          </div>
          {items.length > 40 && (
            <p style={{ fontSize: 12, color: 'var(--muted)' }}>Mostrando las últimas 40 de {items.length}.</p>
          )}
        </>
      )}
    </div>
  );
}
