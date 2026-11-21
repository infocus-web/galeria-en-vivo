'use client';

import { useActionState, useState } from 'react';
import { crearContrato } from '../actions';
import '../contratos.css';

const SIN_GALERIA = ['Sesión de fotos', 'Retrato escolar', 'Restauración fotográfica', 'Mural fotográfico'];
const pesos = (n: number) => `$ ${Math.round(n).toLocaleString('es-AR')}`;

export default function FormContrato({ tipos, ciudad }: { tipos: string[]; ciudad: string }) {
  const [estado, accion, pending] = useActionState(crearContrato, null);
  const [servicio, setServicio] = useState(tipos[0]);
  const [galeria, setGaleria] = useState(true);
  const [total, setTotal] = useState('');
  const [sena, setSena] = useState('30');

  const totalN = Number(total.replace(/\D/g, '')) || 0;
  const senaN = Math.min(100, Math.max(0, Number(sena) || 0));
  const senaMonto = Math.round((totalN * senaN) / 100);

  return (
    <form action={accion} className="f ctr-form">
      <section className="pn-card">
        <h2>El cliente</h2>
        <div className="cols2">
          <label>
            Nombre y apellido *
            <input type="text" name="cliente" required maxLength={120} autoComplete="off" />
          </label>
          <label>
            DNI
            <input type="text" name="cliente_dni" maxLength={20} inputMode="numeric" />
          </label>
        </div>
        <div className="cols2">
          <label>
            WhatsApp / teléfono
            <input type="tel" name="cliente_telefono" maxLength={40} />
          </label>
          <label>
            Correo
            <input type="email" name="cliente_email" maxLength={120} autoCapitalize="none" spellCheck={false} />
          </label>
        </div>
        <label>
          Domicilio
          <input type="text" name="cliente_domicilio" maxLength={200} />
        </label>
      </section>

      <section className="pn-card">
        <h2>El trabajo</h2>
        <div className="cols2">
          <label>
            Tipo de servicio *
            <select
              name="servicio"
              value={servicio}
              onChange={(e) => {
                setServicio(e.target.value);
                setGaleria(!SIN_GALERIA.includes(e.target.value));
              }}
            >
              {tipos.map((x) => (
                <option key={x}>{x}</option>
              ))}
              <option>Otro</option>
            </select>
          </label>
          {servicio === 'Otro' ? (
            <label>
              ¿Cuál?
              <input type="text" name="servicio_otro" required maxLength={80} />
            </label>
          ) : (
            <label>
              Fecha
              <input type="date" name="fecha" />
            </label>
          )}
        </div>
        {servicio === 'Otro' && (
          <label>
            Fecha
            <input type="date" name="fecha" />
          </label>
        )}
        <label>
          Lugar
          <input type="text" name="lugar" maxLength={200} placeholder="Salón, dirección" />
        </label>
        <div className="cols2">
          <label>
            Desde (hora)
            <input type="time" name="hora_desde" />
          </label>
          <label>
            Hasta (hora)
            <input type="time" name="hora_hasta" />
          </label>
        </div>
        <label>
          Qué incluye
          <textarea name="incluye" rows={3} maxLength={1000} placeholder="Cobertura completa, fotos editadas en alta resolución, galería en vivo con QR…" />
        </label>
        <label>
          Adicionales (opcional)
          <textarea name="adicionales" rows={2} maxLength={1000} placeholder="Sesión previa, álbum impreso 30x30, cuadro…" />
        </label>
        <label className="chk">
          <input type="checkbox" name="galeria_en_vivo" checked={galeria} onChange={(e) => setGaleria(e.target.checked)} /> Incluye galería en
          vivo de Fotos en vivo (agrega las condiciones de la galería: 60 días, descarga gratis en HD)
        </label>
      </section>

      <section className="pn-card">
        <h2>Precio y pagos</h2>
        <div className="cols2">
          <label>
            Valor total ($) *
            <input
              type="text"
              name="total"
              required
              inputMode="numeric"
              value={total}
              onChange={(e) => setTotal(e.target.value.replace(/[^\d.]/g, ''))}
              placeholder="350.000"
            />
          </label>
          <label>
            Seña (%) *
            <input type="number" name="sena_pct" required min={0} max={100} value={sena} onChange={(e) => setSena(e.target.value)} />
          </label>
        </div>
        {totalN > 0 && (
          <p className="ctr-cuenta">
            Seña <b>{pesos(senaMonto)}</b> · Saldo <b>{pesos(totalN - senaMonto)}</b>
          </p>
        )}
        <div className="cols2">
          <label>
            Saldo a pagar antes del
            <input type="date" name="saldo_hasta" />
          </label>
          <label>
            Hora extra ($, opcional)
            <input type="text" name="hora_extra" inputMode="numeric" placeholder="40.000" />
          </label>
        </div>
      </section>

      <section className="pn-card">
        <h2>Detalles finales</h2>
        <label>
          Ciudad donde se firma
          <input type="text" name="ciudad_firma" defaultValue={ciudad} maxLength={80} />
        </label>
        <label>
          Condiciones particulares (opcional: se agregan como una cláusula más)
          <textarea name="particulares" rows={3} maxLength={3000} placeholder="Ej.: el cliente provee la comida del fotógrafo en eventos de más de 5 horas." />
        </label>
        <p className="app-bajada" style={{ margin: 0 }}>
          Ya vienen incluidas: seña no reembolsable si cancela el cliente, entrega en 15 días hábiles, derechos de autor, permiso opcional para
          tu portfolio (lo elige el cliente), fuerza mayor y datos personales.
        </p>
      </section>

      <div className="row">
        <button className="btn" disabled={pending}>
          {pending ? 'Creando…' : 'Crear contrato'}
        </button>
        {estado?.error && (
          <span className="err" role="alert">
            {estado.error}
          </span>
        )}
      </div>
    </form>
  );
}
