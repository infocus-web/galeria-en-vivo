// After RAW · modo noche. La ventana no toca Lightroom: pide cosas a app.py (window.pywebview.api),
// que las deja en la cola que consulta el plugin.
// textos que se entienden solos (Pablo no entendía "muy estricta"): qué pasa con las fotos en cada punto
const NIVELES_RECHAZO = ['rechaza muy pocas', 'rechaza pocas', 'normal', 'rechaza más', 'rechaza muchas'];
const NIVELES_RESCATE = ['rescata muchas', 'rescata bastantes', 'normal', 'rescata pocas', 'solo caras muy nítidas'];
const PASOS = ['rechazar', 'revelar', 'encuadrar', 'byn', 'rescatar', 'piel', 'luz'];
const NIVELES_PIEL = ['suave', 'normal', 'fuerte'];
// "C de cada D" fotos casi iguales pasan a blanco y negro (nunca la mejor). Normal: 1 de cada 3
// deslizador 0..9: 0 = ninguna, 1 = 1 de cada 10, ... 8 = 1 de cada 3 (normal), 9 = 1 de cada 2
function bynValores(id) { const n = Math.round(+$(id).value); return n > 0 ? [1, 11 - Math.min(9, n)] : [0, 3]; }
function bynNivel(c, d) { return +c === 0 ? 0 : Math.max(1, Math.min(9, 11 - (+d || 3))); }
function bynTexto(c, d) { return c === 0 ? 'ninguna' : `${c} de cada ${d}${c === 1 && d === 3 ? ' (normal)' : ''}`; }
const $ = (id) => document.getElementById(id);
let cargado = false;      // ya se llenaron los controles con las preferencias de Lightroom
let ejecutando = null;    // id del comando "ejecutar" en curso
const fotos = (n) => `${n} ${Number(n) === 1 ? 'foto' : 'fotos'}`;
let pingId = null;
let pingDesde = 0; // hora local del ping: la que vuelve de Lightroom pierde decimales (daba tiempos negativos)
let ctx = {};

// pestañas
document.querySelectorAll('#pestanas button').forEach((b) => b.addEventListener('click', () => irA(b.dataset.p)));
function irA(p) {
  document.querySelectorAll('#pestanas button').forEach((b) => b.classList.toggle('activa', b.dataset.p === p));
  document.querySelectorAll('.pagina').forEach((s) => s.classList.toggle('activa', s.id === 'p-' + p));
  // 2026-12-17 (Pablo: "nadie entiende por que despues de aprender pone ejecutar"): Ejecutar es de Todo en un clic;
  // en Mi estilo y Licencia no se muestra
  $('btnEjecutar').hidden = p === 'estilo' || p === 'licencia';
}

function opciones(sel, items, valor) {
  sel.innerHTML = '';
  (items || []).forEach((it) => {
    const o = document.createElement('option');
    o.value = it.value; o.textContent = it.title;
    sel.appendChild(o);
  });
  sel.value = valor ?? '';
}

function resumen() {
  $('balance').checked = $('revelar').checked;
  const n = PASOS.filter((k) => $(k).checked).length + ($('revelar').checked ? 1 : 0);
  $('resumen').textContent = `${n} de 8 pasos activos sobre ${fotos(ctx.nFotos ?? 0)}. Antes de tocar nada, te muestro `
    + 'en Progreso cuántas fotos cambia cada paso y te pido confirmación; recién ahí aplico. En Progreso ves las etapas '
    + '(analizar, confirmar, aplicar y, si hace falta, balance por la piel y copias virtuales). Ctrl+Z lo deshace.';
  $('txtRechazo').textContent = NIVELES_RECHAZO[$('nivelRechazo').value - 1];
  $('txtRescate').textContent = NIVELES_RESCATE[$('nivelRescate').value - 1];
  $('txtPiel').textContent = NIVELES_PIEL[$('nivelPiel').value - 1];
  $('txtByn').textContent = bynTexto(...bynValores('bynNivel'));
}
[...PASOS, 'nivelRechazo', 'nivelRescate', 'nivelPiel', 'bynNivel'].forEach((k) => $(k).addEventListener('input', resumen));

function llenarConPrefs(c) {
  const p = c.prefs || {};
  PASOS.forEach((k) => { $(k).checked = p[k] !== false; });
  $('nivelRechazo').value = p.nivelRechazo || 3;
  $('nivelRescate').value = p.nivelRescate || 3;
  $('nivelPiel').value = p.nivelPiel || 2;
  $('bynNivel').value = bynNivel(p.bynCuantas ?? 1, p.bynDe || 3);
  $('intensidad').value = p.intensidad ?? 100;
  $('txtIntensidad').textContent = $('intensidad').value + ' %';
  opciones($('perfil'), c.perfiles, p.perfil);
  opciones($('preset'), c.presets, p.preset);
  cargado = true;
  resumen();
}

function pintar(e) {
  ctx = e.contexto || {};
  const vivo = e.conectado && Object.keys(ctx).length > 0;
  $('conexion').classList.toggle('si', vivo);
  $('conexionTxt').textContent = e.demo ? 'Demo (sin Lightroom)' : (vivo ? 'Conectado con Lightroom' : 'Sin conexión');
  if (ctx.donde !== undefined) $('sub').textContent = `${ctx.donde} · ${fotos(ctx.nFotos)}`;
  if (!cargado && ctx.prefs) llenarConPrefs(ctx);
  else resumen();

  // progreso real (lo manda el plugin desde los LrProgressScope de Todo en un clic)
  const pr = ctx.progreso || {};
  pintarEtapas(pr);
  $('ultimo').textContent = ctx.ultimoResumen || 'Todavía no ejecutaste nada desde esta ventana.';
  $('fotoNombre').textContent = (ctx.foto && ctx.foto.nombre) || 'Foto elegida';
  $('fotoCambios').textContent = (ctx.foto && ctx.foto.cambios) || '';
  $('colecciones').textContent = ctx.colecciones || '';
  $('aprendido').textContent = ctx.aprendido || '';
  pintarAprender(ctx.aprender || {}, vivo && !e.demo, !!(ctx.progreso || {}).activo);
  $('estiloActivo').textContent = ctx.estilo || '';
  $('licencia').textContent = ctx.licencia || '';

  const r = e.respuestas || {};
  if (pingId && r[pingId]) {
    $('pieNota').textContent = `Conectado: Lightroom respondió en ${Math.max(0, Math.round(Date.now() - pingDesde))} ms.`;
    pingId = null;
  }
  if (aprendiendo && r[aprendiendo] && r[aprendiendo].estado !== 'empezado') {
    const x = r[aprendiendo];
    const bien = x.estado === 'terminado';
    $('pieNota').classList.toggle('ok', bien);
    $('pieNota').textContent = bien ? '✓ Listo: ya aprendió de esas fotos.' : 'No se aprendió nada: ' + (x.mensaje || '');
    $('apListo').hidden = !bien;
    aprendiendo = null;
  }
  if (ejecutando && r[ejecutando] && r[ejecutando].estado !== 'empezado') {
    const x = Object.assign({ id: ejecutando }, r[ejecutando]);
    $('pieNota').classList.toggle('ok', x.estado === 'terminado');
    $('pieNota').textContent = x.estado === 'terminado' ? '✓ Terminado. Todo quedó aplicado en Lightroom.'
      : x.estado === 'cancelado' ? 'Cancelado: no se cambió nada.' : 'Error: ' + (x.mensaje || '');
    marcarAplicado(x.estado === 'terminado');
    cerrarCorrida(x.estado, x);
    ejecutando = null;
  }
  pintarConfirmacion(ctx.confirmacion, vivo);
  const enCurso = !!ejecutando || !!pr.activo;
  botonEnCurso(enCurso, pr);
  $('btnEjecutar').disabled = !vivo || enCurso || e.demo;
}

// ---------------------------------------------------------------- Etapas de "Ejecutar"
// Ejecutar no es un solo paso: analiza sin tocar nada, espera tu confirmación y recién ahí aplica (y a veces
// hace dos pasadas más). La lista se ve completa desde el principio. La etapa sale del texto que manda el plugin.
const ETAPAS = [
  { k: 'analizar', nom: 'Analizar las fotos', desc: 'sin tocar nada' },
  { k: 'confirmar', nom: 'Tu confirmación', desc: 'nada se aplica hasta «Hacer todo»' },
  { k: 'aplicar', nom: 'Aplicar en Lightroom', desc: 'rechazar, editar, B&N, encuadrar' },
  { k: 'piel', nom: 'Balance por la piel', desc: 'segunda pasada sobre las editadas' },
  { k: 'copias', nom: 'Copias virtuales', desc: 'para las caras rescatadas que sobran' },
];
let corrida = null; // { etapa: índice actual, plan: {piel, copias}, fin: null | 'terminado' | 'cancelado' | 'error' }

function etapaDe(texto) {
  const t = texto || '';
  if (/^Esperando tu confirmaci/.test(t)) return 1;
  if (/^(Aplicando|Estilo cine)/.test(t)) return 2;
  if (/^Balance por la piel/.test(t)) return 3;
  if (/^Creando copia virtual/.test(t)) return 4;
  return 0;
}

function nuevaCorrida() {
  $('panelFinal').hidden = true;
  $('avisoListo').hidden = true;
  $('pieNota').classList.remove('ok');
  corrida = { etapa: 0, plan: { piel: $('revelar').checked, copias: false, seguro: false }, fin: null };
}

function cerrarCorrida(estado, x) {
  if (!corrida) return;
  corrida.fin = estado === 'terminado' ? 'terminado' : estado === 'cancelado' ? 'cancelado' : 'error';
  corrida.resultado = (x && x.resultado) || null;
  if (x && x.id) corridasCerradas.add(String(x.id));
  corrida.mensaje = (x && x.mensaje) || '';
  corrida.hora = new Date();
  mostrarFinal();
}

// el final tiene que quedar bien claro (pedido de Pablo): panel grande arriba de Progreso, banda verde
// arriba de todo, la pestaña Progreso al frente y la ventana adelante de Lightroom
function mostrarFinal() {
  const c = corrida;
  if (!c || !c.fin) { $('panelFinal').hidden = true; $('avisoListo').hidden = true; return; }
  const ok = c.fin === 'terminado';
  $('panelFinal').hidden = false;
  $('panelFinal').classList.toggle('mal', !ok);
  $('finIcono').textContent = ok ? '✓' : c.fin === 'cancelado' ? '–' : '!';
  $('finTitulo').textContent = ok ? 'Terminado: todo aplicado en Lightroom'
    : c.fin === 'cancelado' ? 'Cancelado: no se cambió nada' : 'Se cortó por un error';
  const hora = (c.hora || new Date()).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' });
  $('finSub').textContent = ok ? `A las ${hora} · ya podés seguir trabajando en Lightroom.`
    : c.fin === 'cancelado' ? `A las ${hora}.` : (c.mensaje || 'Mirá el detalle abajo.');
  const r = c.resultado || {};
  const cifras = ok ? [['editadas', 'Editadas'], ['rechazadas', 'Rechazadas'], ['byn', 'Blanco y negro'],
    ['encuadradas', 'Encuadradas'], ['rescatadas', 'Caras rescatadas'], ['copias', 'Copias virtuales']] : [];
  $('finCifras').innerHTML = '';
  cifras.forEach(([k, t]) => {
    if (!(r[k] > 0) && k !== 'editadas') return;
    const d = document.createElement('div'); d.className = 'cifra';
    const b = document.createElement('b'); b.textContent = String(r[k] || 0);
    const s = document.createElement('span'); s.textContent = t;
    d.append(b, s); $('finCifras').appendChild(d);
  });
  $('finNota').textContent = ok ? 'Si algo no te gusta: Ctrl+Z en Lightroom deshace todo en un paso (las copias virtuales, en otro).' : '';
  $('avisoListo').hidden = !ok;
  irA('progreso');
  if (!c.alFrente) {
    c.alFrente = true;
    try { window.pywebview.api.al_frente(); } catch (e) { /* demo en navegador */ }
  }
}

const corridasCerradas = new Set(); // ids que ya terminaron con su respuesta (no se reabren con un estado atrasado)
function pintarEtapas(pr) {
  // aprender usa la misma barra de progreso, pero no es una corrida de Todo en un clic
  if (pr.tipo === 'aprender' || (pr.corrida && corridasCerradas.has(pr.corrida))) pr = { activo: false, texto: '' };
  if (pr.activo) {
    if (!corrida || corrida.fin) nuevaCorrida();
    corrida.etapa = Math.max(corrida.etapa, etapaDe(pr.texto));
  } else if (corrida && !corrida.fin && !ejecutando && pr.texto) {
    // terminó sin que llegue la respuesta (por ejemplo, ventana abierta a mitad de camino)
    corrida.fin = /^Terminado/.test(pr.texto) ? 'terminado' : /^Error/.test(pr.texto) ? 'error' : 'cancelado';
    corrida.hora = new Date();
    mostrarFinal();
  }
  const c = corrida;
  const lista = ETAPAS.filter((x, i) => i < 3 || !c || i <= c.etapa || (x.k === 'piel' ? c.plan.piel : c.plan.copias));
  const total = lista.length;
  const ol = $('etapas');
  ol.innerHTML = '';
  lista.forEach((x, n) => {
    const i = ETAPAS.indexOf(x);
    let clase = 'falta', est = '', det = '', barra = null;
    if (c) {
      if (i < c.etapa || (c.fin === 'terminado' && i === c.etapa)) { clase = 'hecha'; est = '✓ listo'; }
      else if (i === c.etapa && !c.fin) {
        clase = 'actual'; est = 'en curso';
        det = pr.texto || '';
        if (i === 1) { est = 'esperándote'; det = 'Revisá el resumen de arriba y tocá «Hacer todo» o «Cancelar».'; }
        // aplicar: avance real foto por foto (lo escribe el plugin mientras tiene el catálogo tomado); antes de
        // empezar a escribir (o en Estilo cine, que mide sin saber cuánto falta) queda la barra que va y viene
        else if (i === 2) barra = pr.indeterminado === false && /^Aplicando/.test(det) ? (pr.fraccion || 0) : -1;
        else if (i === 3) {
          const m = /(\d+) de (\d+)/.exec(det);
          barra = m ? +m[1] / +m[2] : -1;
        } else barra = pr.fraccion || 0;
      } else if (i === c.etapa) {
        clase = 'cortada'; est = c.fin === 'cancelado' ? 'cancelado' : 'con error';
        det = c.fin === 'cancelado' ? 'No se cambió nada desde acá.' : (pr.texto || '');
      } else if (c.fin === 'terminado') { clase = 'salteada'; est = 'no hizo falta'; }
      else if (c.fin) { est = '—'; }
      else est = x.k === 'piel' || x.k === 'copias' ? (x.k === 'copias' && c.plan.seguro ? 'falta' : 'si hace falta') : 'falta';
    }
    const li = document.createElement('li');
    li.className = 'etapa ' + clase;
    li.innerHTML = '<span class="num"></span><div class="cuerpo"><div class="nom"></div><div class="det"></div>'
      + '<div class="barraFila" hidden><div class="barraProg"><div></div></div><span class="pct"></span></div></div>'
      + '<span class="est"></span>';
    li.querySelector('.num').textContent = clase === 'hecha' ? '✓' : String(n + 1);
    li.querySelector('.nom').textContent = x.nom;
    const d = document.createElement('span'); d.className = 'desc'; d.textContent = x.desc;
    li.querySelector('.nom').appendChild(d);
    li.querySelector('.det').textContent = det;
    li.querySelector('.est').textContent = est;
    if (barra !== null) {
      li.querySelector('.barraFila').hidden = false;
      const b = li.querySelector('.barraProg');
      b.classList.toggle('sinFin', barra < 0);
      if (barra >= 0) {
        const pct = Math.max(0, Math.min(100, Math.floor(barra * 100))); // 100 % recién cuando terminó de verdad
        b.firstChild.style.width = pct + '%';
        li.querySelector('.pct').textContent = pct + ' %';
      }
    }
    ol.appendChild(li);
  });
  const pos = c ? lista.indexOf(ETAPAS[c.etapa]) + 1 : 0;
  $('etapasTitulo').textContent = !c ? 'Etapas al tocar Ejecutar'
    : c.fin === 'terminado' ? 'Etapas'
    : c.fin ? 'Se cortó en la etapa ' + pos + ' de ' + total
    : 'Etapa ' + pos + ' de ' + total + ' · ' + ETAPAS[c.etapa].nom;
  $('progTexto').textContent = !c ? 'No hay nada corriendo.'
    : c.fin === 'terminado' ? ''
    : c.fin ? (pr.texto || '')
    : 'Mientras corre no hace falta tocar nada: esperá a que esta lista llegue al final.';
}

// mientras corre, el botón dice que está trabajando en vez de invitar a ejecutar
function botonEnCurso(si, pr) {
  const b = $('btnEjecutar');
  if (si) {
    const esperando = corrida && corrida.etapa === 1 && !corrida.fin;
    b.textContent = esperando ? 'Esperando tu confirmación' : 'Trabajando…';
    b.className = 'pastilla';
    b.title = 'Ya está corriendo: mirá las etapas en Progreso.';
    b.dataset.enCurso = '1';
  } else if (b.dataset.enCurso) {
    delete b.dataset.enCurso;
    marcarAplicado(!!(corrida && corrida.fin === 'terminado'));
  }
}

// ---------------------------------------------------------------- "Confirmá antes de aplicar"
// El plugin manda el resumen de Todo en un clic (lo que antes era el diálogo gris de Lightroom) y espera.
// Nada se aplica hasta "Hacer todo"; si se cierra la ventana o pasan 10 minutos, el plugin cancela solo.
const CF_PASOS = ['rechazar', 'revelar', 'byn', 'encuadrar', 'rescatar', 'piel', 'luz'];
let cf = null;            // resumen que se está mostrando
let cfContestado = null;  // id del resumen ya contestado (para no volver a mostrarlo)

function cfCombo() {
  const nR = +$('cf_nivelRechazo').value, nS = +$('cf_nivelRescate').value;
  return (cf.combos || []).find((x) => x.nR === nR && x.nS === nS) || {};
}

// tooltip propio (oscuro): el detalle de cada fila aparece al pasar el mouse
const TIPS = {};
function ponerTip(id, texto) { TIPS[id] = texto; }
function mostrarTip(el, texto) {
  const t = $('tip');
  t.textContent = texto;
  t.hidden = false;
  const r = el.getBoundingClientRect(), w = t.offsetWidth, h = t.offsetHeight;
  let x = Math.min(Math.max(8, r.left + 24), window.innerWidth - w - 8);
  let y = r.bottom + 6;
  if (y + h > window.innerHeight - 8) y = r.top - h - 6;
  t.style.left = x + 'px';
  t.style.top = y + 'px';
}
document.querySelectorAll('#panelConfirmar .cfFila, #panelConfirmar .conTip, #panelConfirmar input[type=range]').forEach((el) => {
  el.addEventListener('mouseenter', () => { const k = TIPS[el.id]; if (k) mostrarTip(el, k); });
  el.addEventListener('mouseleave', () => { $('tip').hidden = true; });
});

function cfTextos() {
  if (!cf) return;
  const k = cfCombo();
  const h = cf.habilitado || {};
  // B&N según "Cuántas a B&N" (versiones viejas del plugin: el número del combo)
  const [bc, bd] = bynValores('cf_bynNivel');
  const bn = (cf.bynCombos || []).find((x) => x.c === bc && x.d === bd) || { byn: k.byn, nGrupos: k.nGrupos };
  const resc = $('cf_rescatar').checked ? (k.nRescates || 0) : 0;
  const nRech = (k.rechazar || 0) - resc, dud = k.dudosas || 0;
  const cant = {
    rechazar: [nRech + (dud ? ` · ${dud} ${dud === 1 ? 'dudosa' : 'dudosas'}` : ''), nRech + dud],
    revelar: [String(k.nRevelar || 0), k.nRevelar || 0],
    byn: [`${bynTexto(...bynValores('cf_bynNivel'))} · ${bn.byn || 0}`, (bn.byn || 0) + (h.byn ? 1 : 0)],
    encuadrar: [String(k.nRecorte || 0), k.nRecorte || 0],
    rescatar: [String(k.nRescates || 0) + (k.nCopias ? ` + ${k.nCopias} copias` : ''), k.nRescates || 0],
    piel: [String(k.nPiel || 0), k.nPiel || 0],
    luz: [String(k.nLuz || 0), k.nLuz || 0],
  };
  CF_PASOS.forEach((p) => {
    $('cfc_' + p).textContent = cant[p][0];
    const apagada = !h[p] || cant[p][1] === 0;
    $('cff_' + p).classList.toggle('apagada', apagada);
    $('cff_' + p).classList.toggle('sinTildar', !$('cf_' + p).checked);
  });
  ponerTip('cff_rechazar', `Rechaza ${nRech} fotos malas: les pone bandera X y las junta en la colección "${cf.colRechazadas}". `
    + `${dud} dudosas van a "${cf.colDudosas}" sin tocarlas. No se borra nada.`);
  ponerTip('cff_revelar', `Edita ${k.nRevelar || 0} fotos con tu estilo y después aplica el ajuste final elegido. `
    + 'Las rechazadas se saltean (salvo las rescatadas).');
  ponerTip('cff_byn', `En cada tanda de fotos casi iguales, la mejor (todos mirando y sonriendo) lleva 3 estrellas y queda en color; `
    + `pasa ${bn.byn || 0} fotos a blanco y negro (${bn.nGrupos || 0} tandas): ${bynTexto(bc, bd)}.`);
  ponerTip('cf_bynNivel', `Cuántas a blanco y negro: ${bynTexto(bc, bd)} · ${bn.byn || 0} fotos. A la izquierda ninguna, a la derecha 1 de cada 2. La mejor nunca pasa.`);
  ponerTip('cff_encuadrar', `Recorta ${k.nRecorte || 0} fotos con encuadre automático y las junta en la colección "${cf.colEncuadre}". `
    + 'Las que ya tenían recorte no se tocan.');
  ponerTip('cff_rescatar', `La imagen dentro de la imagen: ${k.nRescates || 0} de las malas tienen una cara nítida. `
    + `No se rechazan: se editan y se recortan a esa cara (+ ${k.nCopias || 0} copias virtuales).`);
  ponerTip('cff_piel', `Suaviza la piel de las caras en ${k.nPiel || 0} fotos con la máscara IA "Piel facial" de Lightroom: `
    + 'baja la textura y un poco la claridad y aclara apenas las ojeras. Solo en fotos con una cara grande; '
    + `las junta en la colección "After RAW - Piel suavizada (revisar)".`);
  ponerTip('cff_luz', `Máscaras IA de Lightroom en ${k.nLuz || 0} fotos: aclara el sujeto cuando está a contraluz `
    + '(hasta +0,6 EV, cuidando las altas luces) y baja el cielo quemado. Las junta en "After RAW - Sujeto y cielo (revisar)".');
  ponerTip('cf_nivelPiel', `Nivel de la piel suave: ${NIVELES_PIEL[$('cf_nivelPiel').value - 1]} (izquierda suave, derecha fuerte)`);
  ponerTip('cf_nivelRechazo', `Rechazar: ${NIVELES_RECHAZO[$('cf_nivelRechazo').value - 1]} (a la izquierda rechaza solo las muy movidas; a la derecha también las un poco blandas)`);
  ponerTip('cf_nivelRescate', `Rescatar caras: ${NIVELES_RESCATE[$('cf_nivelRescate').value - 1]} (a la izquierda rescata muchas aunque la cara esté algo blanda; a la derecha solo caras muy nítidas)`);
  ponerTip('cfDeshacer', 'Todo queda en un solo paso del historial de Lightroom: un Ctrl+Z lo deshace entero '
    + '(las copias virtuales, en otro paso). Las rechazadas se saltean al editar, pasar a B&N y encuadrar, salvo las rescatadas.');
  $('cf_nivelRechazo').disabled = !h.rechazar || !$('cf_rechazar').checked;
  $('cf_ajusteFinal').disabled = !h.revelar || !$('cf_revelar').checked;
  $('cf_nivelRescate').disabled = !h.rescatar || !$('cf_rescatar').checked;
  $('cf_nivelPiel').disabled = !h.piel || !$('cf_piel').checked;
  $('cf_bynNivel').disabled = !h.byn || !$('cf_byn').checked;
}
CF_PASOS.concat(['nivelRechazo', 'nivelRescate', 'nivelPiel', 'bynNivel']).forEach((k) => $('cf_' + k).addEventListener('input', cfTextos));

function mostrarConfirmacion(c) {
  cf = c;
  const v = c.valores || {}, h = c.habilitado || {};
  $('cfTitulo').textContent = `Confirmá antes de aplicar · ${fotos(c.nFotos)}`;
  CF_PASOS.forEach((k) => {
    $('cf_' + k).checked = !!v[k];
    $('cf_' + k).disabled = !h[k];
  });
  $('cf_nivelRechazo').value = v.nivelRechazo || 3;
  $('cf_nivelRescate').value = v.nivelRescate || 3;
  $('cf_nivelPiel').value = v.nivelPiel || 2;
  $('cf_bynNivel').value = bynNivel(v.bynCuantas ?? 1, v.bynDe || 3);
  opciones($('cf_ajusteFinal'), c.presets, v.ajusteFinal || '');
  const notas = Array.isArray(c.notas) ? c.notas : [];
  $('cfAvisos').textContent = notas.length === 1 ? '· 1 aviso' : `· ${notas.length} avisos`;
  $('cfAvisos').hidden = notas.length === 0;
  ponerTip('cfAvisos', notas.join('\n'));
  $('cfHacer').disabled = $('cfCancelar').disabled = false;
  $('panelConfirmar').hidden = false;
  $('aviso').hidden = false;
  cfTextos();
  irA('progreso');
  try { window.pywebview.api.al_frente(); } catch (e) { /* sin pywebview (demo en navegador) */ }
  $('pieNota').textContent = 'Esperando tu confirmación: nada se aplica hasta que toques «Hacer todo».';
}

function ocultarConfirmacion() {
  cf = null;
  $('panelConfirmar').hidden = true;
  $('aviso').hidden = true;
  $('tip').hidden = true;
}

function pintarConfirmacion(c, vivo) {
  const pendiente = vivo && c && c.id && c.id !== cfContestado;
  if (pendiente && (!cf || cf.id !== c.id)) mostrarConfirmacion(c);
  else if (!pendiente && cf) ocultarConfirmacion();
}

async function contestar(decision) {
  if (!cf) return;
  const params = { para: cf.id, decision, nivelRechazo: $('cf_nivelRechazo').value,
    nivelRescate: $('cf_nivelRescate').value, nivelPiel: $('cf_nivelPiel').value, bynCuantas: bynValores('cf_bynNivel')[0], bynDe: bynValores('cf_bynNivel')[1], ajusteFinal: $('cf_ajusteFinal').value };
  CF_PASOS.forEach((k) => { params[k] = $('cf_' + k).checked ? '1' : '0'; });
  if (decision === 'hacer' && !CF_PASOS.some((k) => $('cf_' + k).checked)) {
    $('pieNota').textContent = 'No hay ningún paso tildado: tocá Cancelar si no querés hacer nada.';
    return;
  }
  $('cfHacer').disabled = $('cfCancelar').disabled = true;
  if (decision === 'hacer' && corrida) {
    const k = cfCombo();
    corrida.plan = { piel: $('cf_revelar').checked, copias: $('cf_rescatar').checked && (k.nCopias || 0) > 0, seguro: true };
    corrida.etapa = Math.max(corrida.etapa, 2);
  }
  cfContestado = cf.id;
  await window.pywebview.api.confirmar(params);
  ocultarConfirmacion();
  $('pieNota').textContent = decision === 'hacer' ? 'Confirmado: aplicando en Lightroom. Seguí las etapas en Progreso.' : 'Cancelado: no se cambió nada.';
}
$('cfHacer').addEventListener('click', () => contestar('hacer'));
$('cfCancelar').addEventListener('click', () => contestar('cancelar'));
$('aviso').addEventListener('click', () => irA('progreso'));
$('avisoListo').addEventListener('click', () => irA('progreso'));

async function ciclo() {
  try { pintar(await window.pywebview.api.estado()); } catch (err) { /* la ventana se está cerrando */ }
  setTimeout(ciclo, 500);
}

// después de aplicar, el botón deja de invitar a correrlo otra vez sobre las mismas fotos
function marcarAplicado(si) {
  const b = $('btnEjecutar');
  b.textContent = si ? 'Volver a ejecutar' : 'Ejecutar';
  b.className = si ? 'pastilla' : 'principal';
  b.title = si ? 'Ya se aplicó. Volver a ejecutar lo aplica otra vez encima.' : '';
}
document.querySelectorAll('input, select').forEach((el) => el.addEventListener('change', () => {
  if (!el.closest('#panelConfirmar')) marcarAplicado(false);
}));

$('btnEjecutar').addEventListener('click', async () => {
  const params = { nivelRechazo: $('nivelRechazo').value, nivelRescate: $('nivelRescate').value, nivelPiel: $('nivelPiel').value,
    bynCuantas: bynValores('bynNivel')[0], bynDe: bynValores('bynNivel')[1],
    perfil: $('perfil').value, preset: $('preset').value, intensidad: $('intensidad').value };
  PASOS.forEach((k) => { params[k] = $(k).checked ? '1' : '0'; });
  if (!PASOS.some((k) => $(k).checked)) { $('pieNota').textContent = 'No hay ningún paso tildado.'; return; }
  nuevaCorrida();
  ejecutando = await window.pywebview.api.ejecutar(params);
  $('pieNota').textContent = 'Etapa 1: analizando las fotos sin tocar nada. Después te muestro el resumen para que confirmes.';
  irA('progreso');
});
// ---------------------------------------------------------------- Aprender de una selección (Mi estilo)
let aprendiendo = null;
function pintarAprender(a, vivo, ocupado) {
  const nSel = a.seleccionadas || 0, nCol = a.coleccion ?? -1;
  if (a.nombreColeccion) $('apNombreCol').textContent = a.nombreColeccion;
  $('apSel').textContent = nSel ? `Aprender de las ${fotos(nSel)} seleccionadas` : 'Seleccioná fotos en Lightroom';
  $('apCol').hidden = nCol < 0;
  $('apCol').textContent = `Aprender de la colección (${fotos(Math.max(0, nCol))})`;
  $('apCrear').hidden = nCol >= 0;
  $('apSel').disabled = !vivo || ocupado || !nSel;
  $('apCol').disabled = !vivo || ocupado || nCol <= 0;
  $('apCrear').disabled = !vivo;
  $('apUltimo').textContent = a.ultimo || '';
}
async function aprender(origen) {
  aprendiendo = await window.pywebview.api.aprender({ origen, evento: $('apEvento').value.trim() });
  $('apListo').hidden = true;
  $('pieNota').classList.remove('ok');
  $('pieNota').textContent = 'Aprendiendo de tus fotos: leo cada una y después reentreno (puede tardar unos minutos).';
}
function irAAprender() {
  irA('estilo');
  const p = $('panelAprender');
  p.scrollIntoView({ behavior: 'smooth', block: 'start' });
  p.classList.remove('resalte'); void p.offsetWidth; p.classList.add('resalte');
}
$('btnAprenderArriba').addEventListener('click', irAAprender);
$('apSel').addEventListener('click', () => aprender('seleccion'));
$('apCol').addEventListener('click', () => aprender('coleccion'));
$('apCrear').addEventListener('click', async () => {
  await window.pywebview.api.crear_coleccion();
  $('pieNota').textContent = 'Listo: arrastrá a esa colección las fotos que ya editaste y después tocá «Aprender de la colección».';
});

$('intensidad').addEventListener('input', () => { $('txtIntensidad').textContent = $('intensidad').value + ' %'; });
$('intensidad').addEventListener('change', () => window.pywebview.api.guardar_intensidad($('intensidad').value));
$('apIrTodo').addEventListener('click', () => irA('todo'));
$('btnCerrar').addEventListener('click', () => window.pywebview.api.cerrar());

window.addEventListener('pywebviewready', async () => {
  pingDesde = Date.now();
  pingId = await window.pywebview.api.ping();
  ciclo();
});
