import type { Contrato as TContrato } from '@/lib/contratos';
import { fechaLarga, pesos } from '@/lib/contratos';
import './contrato.css';

/** Documento del contrato. Lo usan el panel (vista/PDF) y el link público del cliente. */
export default function Contrato({ c, logo, sitio }: { c: TContrato; logo: string | null; sitio: string }) {
  const d = c.datos;
  const sena = Math.round((d.total * d.sena_pct) / 100);
  const saldo = d.total - sena;
  const emitido = new Date(c.creado_en);
  const horario = d.hora_desde && d.hora_hasta ? `${d.hora_desde} a ${d.hora_hasta} h` : d.hora_desde ? `Desde las ${d.hora_desde} h` : '';
  const aceptado = c.estado === 'aceptado';
  let n = 0;
  const num = () => String(++n).padStart(2, '0');
  const firmaDia = aceptado && c.aceptado_en ? new Date(c.aceptado_en) : emitido;

  return (
    <article className="cto">
      <header className="cto-cab">
        <div className="cto-marca">
          {logo ? <img src={logo} alt={d.estudio} /> : d.estudio}
          <small>Servicios fotográficos</small>
        </div>
        <div className="cto-meta">
          <b>CONTRATO N.º {c.numero}</b>
          Emitido el {emitido.toLocaleDateString('es-AR', { day: 'numeric', month: 'long', year: 'numeric' })}
        </div>
      </header>

      <h1>Contrato de Servicios Fotográficos</h1>
      <p className="cto-sub">Celebrado entre las partes que se detallan a continuación</p>

      <h2><span>{num()}</span>Las partes</h2>
      <p>
        Por una parte, <b>{d.titular}</b>
        {d.titular_dni && <>, DNI {d.titular_dni}</>}
        {d.titular_domicilio && <>, con domicilio en {d.titular_domicilio}</>}, en representación de <b>{d.estudio}</b>, en adelante{' '}
        <b>«EL FOTÓGRAFO»</b>; y por la otra, <b>{d.cliente}</b>
        {d.cliente_dni && <>, DNI {d.cliente_dni}</>}
        {d.cliente_domicilio && <>, con domicilio en {d.cliente_domicilio}</>}
        {d.cliente_telefono && <>, teléfono {d.cliente_telefono}</>}
        {d.cliente_email && <> y correo {d.cliente_email}</>}, en adelante <b>«EL CLIENTE»</b>. Ambas partes acuerdan celebrar el presente
        contrato, que se regirá por las siguientes cláusulas.
      </p>

      <h2><span>{num()}</span>Objeto del servicio</h2>
      <p>EL FOTÓGRAFO se compromete a realizar el siguiente trabajo:</p>
      <div className="cto-ficha">
        <div><label>Servicio</label>{d.servicio}</div>
        <div><label>Fecha</label>{d.fecha ? fechaLarga(d.fecha) : 'A coordinar'}</div>
        <div><label>Lugar</label>{d.lugar || 'A coordinar'}</div>
        <div><label>Horario</label>{horario || 'A coordinar'}</div>
        <div className="cto-ancho"><label>Incluye</label>{d.incluye || '—'}</div>
        {d.adicionales && <div className="cto-ancho"><label>Adicionales</label>{d.adicionales}</div>}
      </div>
      {d.hora_extra ? (
        <p>
          El tiempo de cobertura adicional solicitado el día del trabajo se cobrará a razón de <b>{pesos(d.hora_extra)}</b> por hora o
          fracción, sujeto a disponibilidad del FOTÓGRAFO.
        </p>
      ) : null}

      <h2><span>{num()}</span>Precio y forma de pago</h2>
      <table className="cto-tabla">
        <tbody>
          <tr><td>Valor total del servicio</td><td>{pesos(d.total)}</td></tr>
          <tr><td>Seña para reservar la fecha ({d.sena_pct} %), a abonar a la firma</td><td>{pesos(sena)}</td></tr>
          <tr className="cto-total">
            <td>Saldo a abonar{d.saldo_hasta ? <> antes del {fechaLarga(d.saldo_hasta)}</> : ' antes del trabajo'}</td>
            <td>{pesos(saldo)}</td>
          </tr>
        </tbody>
      </table>
      <p>
        Los pagos podrán realizarse por transferencia bancaria, Mercado Pago o en efectivo. La fecha queda reservada exclusivamente a partir
        de la acreditación de la seña. Si el saldo no estuviera abonado en la fecha indicada, EL FOTÓGRAFO podrá suspender la prestación del
        servicio sin que ello genere derecho a reclamo alguno.
      </p>

      <h2><span>{num()}</span>Reserva, cancelación y reprogramación</h2>
      <p>
        La seña tiene por objeto reservar la fecha en forma exclusiva para EL CLIENTE, rechazando EL FOTÓGRAFO otros trabajos para ese día.
        Por ese motivo, <b>en caso de cancelación por parte del CLIENTE, cualquiera sea la causa, la seña no será reintegrada.</b>
      </p>
      <p>
        Si la cancelación fuera responsabilidad del FOTÓGRAFO, este reintegrará la totalidad de las sumas recibidas o, de común acuerdo con
        EL CLIENTE, proveerá un fotógrafo profesional de calidad equivalente como reemplazo.
      </p>

      <h2><span>{num()}</span>Entrega del material</h2>
      <ul>
        {d.galeria_en_vivo && (
          <li>
            <b>Galería en vivo:</b> durante el evento, las fotografías se publican en una galería online en <b>fotosenvivo.com</b>, a la que
            los invitados acceden escaneando un código QR.
          </li>
        )}
        <li>
          <b>Fotos editadas:</b> la selección final editada en alta resolución se entregará dentro de los <b>15 (quince) días hábiles</b>{' '}
          posteriores al trabajo.
        </li>
        {d.galeria_en_vivo && (
          <>
            <li>
              <b>Vigencia de la galería:</b> la galería online permanece activa durante <b>60 (sesenta) días</b> desde el evento. Antes del
              vencimiento, EL CLIENTE podrá <b>descargar gratis todas sus fotos en alta resolución</b> o, si lo desea, mantenerla online
              mediante una renovación opcional de $ 5.000 por mes o $ 45.000 por año.
            </li>
            <li>
              Vencido el plazo sin renovación, la galería se desactiva y se otorgan 30 (treinta) días de gracia, luego de los cuales las
              fotografías se eliminan definitivamente de la plataforma. Es responsabilidad del CLIENTE resguardar su copia.
            </li>
          </>
        )}
      </ul>

      <h2><span>{num()}</span>Estilo, selección y edición</h2>
      <p>
        EL CLIENTE contrata al FOTÓGRAFO conociendo su estilo de trabajo. La selección de las imágenes a entregar y su edición quedan a
        criterio profesional del FOTÓGRAFO. No se entregan archivos sin editar ni archivos originales de cámara (RAW). Los retoques especiales
        fuera de la edición estándar podrán presupuestarse por separado.
      </p>

      <h2><span>{num()}</span>Derechos de autor</h2>
      <p>
        Conforme a la Ley 11.723 de Propiedad Intelectual, EL FOTÓGRAFO es el autor de las fotografías y conserva sus derechos de autor. Se
        concede al CLIENTE una licencia de uso <b>personal y no comercial</b>: podrá imprimirlas, compartirlas en sus redes sociales y
        conservarlas sin limitación de tiempo. Para cualquier uso comercial, publicitario o de reventa se requerirá autorización previa y por
        escrito del FOTÓGRAFO. Se solicita mencionar al autor al publicarlas en redes.
      </p>

      <h2><span>{num()}</span>Uso de las imágenes por parte del fotógrafo</h2>
      <p>
        EL FOTÓGRAFO podrá mostrar una selección de las fotografías en su portfolio web y en sus redes sociales con fines exclusivamente de
        difusión de su trabajo, <b>solo si EL CLIENTE lo autoriza</b>. EL CLIENTE marca su elección:
      </p>
      <div className="cto-opcion">
        <div>
          <span className="cto-caja">{c.autoriza_uso === true ? '✓' : ''}</span>
          <b>Autorizo</b> el uso de las fotografías en el portfolio y las redes sociales del FOTÓGRAFO.
        </div>
        <div>
          <span className="cto-caja">{c.autoriza_uso === false ? '✓' : ''}</span>
          <b>No autorizo</b> su publicación. Las fotos serán de uso privado.
        </div>
      </div>
      <p>
        Si en las fotografías aparecieran personas menores de edad, la autorización es otorgada por EL CLIENTE en su carácter de madre, padre
        o responsable a cargo. EL CLIENTE podrá revocar esta autorización en cualquier momento mediante aviso escrito, sin efecto sobre las
        publicaciones realizadas con anterioridad.
      </p>

      <h2><span>{num()}</span>Compromisos del cliente</h2>
      <p>
        EL CLIENTE se compromete a: (a) gestionar ante el salón o lugar del trabajo los permisos necesarios para el FOTÓGRAFO; (b) informar
        con anticipación horarios, momentos clave y cualquier restricción del lugar; (c) brindar un trato respetuoso al FOTÓGRAFO y a su
        equipo. Si el lugar o terceros impidieran o limitaran el trabajo, EL FOTÓGRAFO no será responsable por las tomas que no pudieran
        realizarse.
      </p>

      <h2><span>{num()}</span>Responsabilidad y fuerza mayor</h2>
      <p>
        EL FOTÓGRAFO trabaja con equipo profesional y de respaldo, y toma todos los recaudos razonables para resguardar el material. Ante una
        falla técnica ajena a su voluntad, pérdida o daño del material, su responsabilidad queda limitada a la devolución de las sumas
        abonadas por EL CLIENTE. Ninguna de las partes será responsable por incumplimientos causados por caso fortuito o fuerza mayor
        (enfermedad grave, accidente, catástrofes, disposiciones de la autoridad); en tal supuesto, las partes acordarán de buena fe una nueva
        fecha o la devolución de lo abonado, salvo la seña.
      </p>

      {d.particulares && (
        <>
          <h2><span>{num()}</span>Condiciones particulares</h2>
          <p className="cto-pre">{d.particulares}</p>
        </>
      )}

      <h2><span>{num()}</span>Datos personales</h2>
      <p>
        Los datos del CLIENTE se utilizarán únicamente para la ejecución de este contrato y no serán cedidos a terceros, de acuerdo con la
        Ley 25.326 de Protección de Datos Personales.
      </p>

      <h2><span>{num()}</span>Jurisdicción</h2>
      <p>
        Para cualquier controversia derivada del presente contrato, las partes se someten a la jurisdicción de los tribunales ordinarios de{' '}
        {d.jurisdiccion || 'la ciudad del FOTÓGRAFO'}, renunciando a cualquier otro fuero. Las partes constituyen domicilio en los indicados en
        la cláusula primera.
      </p>

      <div className="cto-final">
      <p className="cto-cierre">
        En prueba de conformidad, se firma el presente en {d.ciudad_firma || d.jurisdiccion || '________'}, el{' '}
        {firmaDia.toLocaleDateString('es-AR', { day: 'numeric', month: 'long', year: 'numeric' })}.
      </p>

      <div className="cto-firmas">
        <div className="cto-firma"><b>{d.titular}</b>EL FOTÓGRAFO</div>
        <div className="cto-firma">
          <b>{aceptado ? c.aceptado_nombre : d.cliente}</b>EL CLIENTE{(c.aceptado_dni || d.cliente_dni) && <> · DNI {c.aceptado_dni || d.cliente_dni}</>}
        </div>
      </div>

      {aceptado && c.aceptado_en ? (
        <div className="cto-sello">
          <b>Aceptado electrónicamente</b> por {c.aceptado_nombre} (DNI {c.aceptado_dni}) el{' '}
          {new Date(c.aceptado_en).toLocaleString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires', dateStyle: 'long', timeStyle: 'short' })} h
          {c.aceptado_ip && <> · IP {c.aceptado_ip}</>} · Código <b>{c.codigo}</b>. Verificable en {sitio}/contrato/{c.codigo}
        </div>
      ) : (
        <div className="cto-sello cto-pend">Pendiente de aceptación del cliente · Código {c.codigo}</div>
      )}
      </div>

      <footer className="cto-pie">
        <span>{d.estudio} · fotosenvivo.com</span>
        <span>Contrato N.º {c.numero}</span>
      </footer>
    </article>
  );
}
