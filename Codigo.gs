// Espacio Carús · plantillas de correo (06/12/2026). Sin dependencias.
// Todo lo que escribe la clienta se escapa: el correo nunca lleva HTML ajeno.

const WEB = 'https://www.espaciocarus.com';
const TEL = '635 82 65 20';
const WA = 'https://wa.me/34635826520';
const MAPS = 'https://www.google.com/maps/search/?api=1&query=Espacio+Car%C3%BAs+Boadilla+del+Monte';

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const corto = (s, n) => String(s == null ? '' : s).replace(/[\r\n]+/g, ' ').trim().slice(0, n);

// Datos de la reserva, limpios y con longitud máxima
function limpiar(c) {
  c = c || {};
  return {
    origen: ['centro', 'online'].includes(c.origen) ? c.origen : 'centro',
    nombre: corto(c.nombre, 80),
    email: corto(c.email, 120).toLowerCase(),
    telefono: corto(c.telefono, 30),
    tratamiento: corto(c.tratamiento, 120),
    fecha: /^\d{4}-\d{2}-\d{2}$/.test(c.fecha || '') ? c.fecha : '',
    hora: /^\d{1,2}:\d{2}$/.test(c.hora || '') ? c.hora.padStart(5, '0') : '',
    comentarios: String(c.comentarios || '').trim().slice(0, 600),
    bono: /^CAR-?[A-Z0-9]{6}$/i.test(c.bono || '') ? c.bono.toUpperCase() : '',
    duracion: Math.min(Math.max(parseInt(c.duracion, 10) || 0, 0), 240),
  };
}
const emailValido = e => /^[^\s@<>()",;]+@[^\s@<>()",;]+\.[a-z]{2,}$/i.test(e || '');

function fechaLarga(iso) {
  // Sin Intl: funciona igual en Node y en Google Apps Script
  const DIAS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
  const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const p = String(iso || '').split('-').map(Number);
  if (p.length !== 3 || !p[0]) return String(iso || '');
  const d = new Date(Date.UTC(p[0], p[1] - 1, p[2], 12));
  return `${DIAS[d.getUTCDay()]}, ${p[2]} de ${MESES[p[1] - 1]}`;
}
const nombrePila = n => (String(n || '').trim().split(/\s+/)[0] || '');

// Diseño común (tablas e estilos en línea: es lo que mejor se ve en Gmail, Outlook y móvil)
function marco(titular, cuerpo, preheader) {
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(String(titular).replace(/<[^>]+>/g, ''))}</title></head>
<body style="margin:0;padding:0;background:#f4ede1;">
<span style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(preheader || '')}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4ede1;"><tr><td align="center" style="padding:28px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fbf8f2;border:1px solid #e2d5bf;border-radius:10px;">
<tr><td align="center" style="padding:28px 28px 8px;"><a href="${WEB}"><img src="${WEB}/assets/img/logo-carus.png" alt="Espacio Carús" width="170" style="display:block;border:0;width:170px;height:auto;"></a></td></tr>
<tr><td style="padding:8px 32px 30px;font-family:Helvetica,Arial,sans-serif;color:#3a2e25;font-size:15px;line-height:1.55;">
<h1 style="font-family:Georgia,'Times New Roman',serif;font-weight:normal;font-size:26px;line-height:1.2;color:#1e1611;margin:14px 0 14px;text-align:center;">${titular}</h1>
${cuerpo}
</td></tr>
<tr><td style="padding:18px 32px 24px;border-top:1px solid #e2d5bf;font-family:Helvetica,Arial,sans-serif;font-size:12px;line-height:1.6;color:#7d6b5b;text-align:center;">
<b style="color:#3a2e25">Espacio Carús</b> · C/ Isabel II 26, local 12-2 · 28660 Boadilla del Monte<br>
<a href="tel:+34635826520" style="color:#a46a36;text-decoration:none">${TEL}</a> · <a href="${WA}" style="color:#a46a36;text-decoration:none">WhatsApp</a> · <a href="${WEB}" style="color:#a46a36;text-decoration:none">espaciocarus.com</a><br>
<i style="font-family:Georgia,serif;">Tu bienestar, nuestra alma</i>
</td></tr></table>
</td></tr></table></body></html>`;
}

function fichaCita(c, pago) {
  const fila = (k, v) => `<tr><td style="padding:7px 0;color:#7d6b5b;font-size:12px;text-transform:uppercase;letter-spacing:.04em;width:34%;padding-right:10px;vertical-align:top;">${k}</td><td style="padding:7px 0;font-weight:bold;color:#1e1611;">${v}</td></tr>`;
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#ffffff;border:1px solid #e2d5bf;border-radius:8px;margin:6px 0 20px;"><tr><td style="padding:14px 20px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-family:Helvetica,Arial,sans-serif;font-size:15px;">
${fila('Tratamiento', esc(c.bono ? c.tratamiento.replace(/\s*·\s*bono\s+CAR-?[A-Z0-9]{6}$/i, '') : c.tratamiento))}${fila('Día', esc(fechaLarga(c.fecha)))}${fila('Hora', esc(c.hora) + ' h')}${fila('Pago', esc(pago))}
</table></td></tr></table>`;
}

function boton(href, texto) {
  return `<table role="presentation" cellpadding="0" cellspacing="0" align="center" style="margin:6px auto 18px;"><tr><td style="background:#a46a36;border-radius:30px;">
<a href="${href}" style="display:inline-block;padding:12px 26px;font-family:Helvetica,Arial,sans-serif;font-size:15px;color:#ffffff;text-decoration:none;font-weight:bold;">${texto}</a></td></tr></table>`;
}

// Correo para la clienta. tipo: 'recibida' (reserva para pagar en el centro o con bono) | 'pagada' (pago online hecho)
function correoClienta(c, tipo) {
  const hola = nombrePila(c.nombre) ? `Hola ${esc(nombrePila(c.nombre))},` : 'Hola,';
  const pagada = tipo === 'pagada';
  const pago = pagada ? 'Pagado online' : (c.bono ? `Sesión de tu bono ${c.bono} (no pagas nada)` : 'En el centro, el día de la cita');
  const asunto = pagada ? 'Tu cita está reservada y pagada · Espacio Carús' : 'Hemos recibido tu reserva · Espacio Carús';
  const intro = pagada
    ? 'Tu pago se ha completado y tu cita está reservada. Estos son los datos:'
    : 'Hemos recibido tu reserva. Te la confirmaremos por WhatsApp o por teléfono lo antes posible. Estos son los datos:';
  const cuerpo = `<p style="margin:0 0 12px;">${hola}</p><p style="margin:0 0 12px;">${intro}</p>
${fichaCita(c, pago)}
<p style="margin:0 0 6px;"><b>Dónde:</b> C/ Isabel II 26, local 12-2, Boadilla del Monte. <a href="${MAPS}" style="color:#a46a36;">Ver en el mapa</a></p>
<p style="margin:0 0 18px;"><b>¿Necesitas cambiarla o anularla?</b> Escríbenos por WhatsApp o llámanos al ${TEL} con la mayor antelación posible, así podemos dar tu hora a otra persona.</p>
${boton(WA, 'Escribir por WhatsApp')}
<p style="margin:0;text-align:center;">¡Te esperamos!<br><span style="font-family:Georgia,serif;font-style:italic;color:#7a4a22;">El equipo de Espacio Carús</span></p>`;
  const texto = `${hola.replace(/&#39;/g, "'")}\n\n${intro}\n\nTratamiento: ${c.tratamiento}\nDía: ${fechaLarga(c.fecha)}\nHora: ${c.hora} h\nPago: ${pago}\n\n` +
    `Dónde: C/ Isabel II 26, local 12-2, Boadilla del Monte.\n¿Necesitas cambiarla o anularla? Escríbenos por WhatsApp o llámanos al ${TEL}.\n\nEspacio Carús · ${WEB}`;
  return { asunto, html: marco(pagada ? 'Tu cita está <i style="color:#7a4a22">reservada</i>' : 'Hemos recibido <i style="color:#7a4a22">tu reserva</i>', cuerpo,
                               `${c.tratamiento} · ${fechaLarga(c.fecha)} a las ${c.hora} h`), texto };
}

// Aviso interno para el centro (todos los datos)
function correoCentro(c, tipo) {
  const etiqueta = tipo === 'pagada' ? 'PAGADA ONLINE' : (c.origen === 'online' ? 'pendiente de pago online' : (c.bono ? 'con bono ' + c.bono : 'pago en el centro'));
  const asunto = `Nueva reserva web: ${c.tratamiento} · ${fechaLarga(c.fecha)} ${c.hora} — ${c.nombre}`;
  const fila = (k, v) => `<tr><td style="padding:4px 12px 4px 0;color:#7d6b5b;">${k}</td><td style="padding:4px 0;"><b>${v}</b></td></tr>`;
  const cuerpo = `<table role="presentation" cellpadding="0" cellspacing="0" style="font-family:Helvetica,Arial,sans-serif;font-size:14px;">
${fila('Estado', esc(etiqueta))}${fila('Tratamiento', esc(c.bono ? c.tratamiento.replace(/\s*·\s*bono\s+CAR-?[A-Z0-9]{6}$/i, '') : c.tratamiento))}${fila('Día', esc(fechaLarga(c.fecha)))}${fila('Hora', esc(c.hora))}
${fila('Nombre', esc(c.nombre))}${fila('Teléfono', esc(c.telefono || '—'))}${fila('Email', esc(c.email || '—'))}${fila('Comentarios', esc(c.comentarios || '—').replace(/\n/g, '<br>'))}
</table><p style="margin:18px 0 0;">Ya está en la agenda del panel como <b>pendiente</b>: confírmala con la clienta y asígnale profesional.</p>
${boton(WEB + '/panel/', 'Abrir el panel')}`;
  const texto = `Nueva reserva web (${etiqueta})\n\n${c.tratamiento}\n${fechaLarga(c.fecha)} ${c.hora}\n${c.nombre} · ${c.telefono || '—'} · ${c.email || '—'}\n${c.comentarios || ''}\n\n${WEB}/panel/`;
  return { asunto, html: marco('Nueva reserva <i style="color:#7a4a22">web</i>', cuerpo, `${c.nombre} · ${c.tratamiento}`), texto };
}


// ===================================================================== Apps Script (cuenta espaciocarus@gmail.com)
// Recibe las reservas del servidor de Render y envía los correos (MailApp) y crea el evento (CalendarApp).
// Funciona con la propia cuenta: no hay claves ni permisos que caduquen.
// Protección: datos escapados (plantillas de arriba), sin duplicados y límites de envío por hora y por día.

const LIMITE_HORA = 25, LIMITE_DIA = 80;   // correos máximos (el límite de Gmail para scripts es ~100/día)

function doGet() {
  return ContentService.createTextOutput(JSON.stringify({ ok: true, servicio: 'correo Carús', version: '06/12/2026' }))
    .setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  let out = { ok: false };
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
    const body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    out = atender(body);
  } catch (err) {
    out = { ok: false, error: String(err && err.message || err).slice(0, 120) };
  } finally {
    try { lock.releaseLock(); } catch (x) {}
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

function cuenta(clave, max, segundos) {
  const cache = CacheService.getScriptCache();
  const n = Number(cache.get(clave) || 0);
  if (n >= max) return false;
  cache.put(clave, String(n + 1), segundos);
  return true;
}
function primeraVez(clave) {
  const cache = CacheService.getScriptCache();
  if (cache.get('v|' + clave)) return false;
  cache.put('v|' + clave, '1', 21600);   // 6 horas
  return true;
}
function enviar(to, m, replyTo) {
  const ahora = new Date();
  const h = 'h|' + Utilities.formatDate(ahora, 'Europe/Madrid', 'yyyyMMddHH');
  const d = 'd|' + Utilities.formatDate(ahora, 'Europe/Madrid', 'yyyyMMdd');
  if (!cuenta(h, LIMITE_HORA, 3700) || !cuenta(d, LIMITE_DIA, 90000)) return false;
  const opt = { to: to, subject: m.asunto, htmlBody: m.html, body: m.texto, name: 'Espacio Carús' };
  if (replyTo) opt.replyTo = replyTo;
  MailApp.sendEmail(opt);
  return true;
}

function duracionDe(c) {
  if (c.duracion) return c.duracion;
  const DUR = { 'peeling': 45, 'hialuronic pen': 50, 'drenaje linfático facial': 45, 'cromoterapia y mascarilla': 15, 'método osira': 75,
    'masaje relajante': 50, 'detox body': 45, 'oligocheck': 15, 'micropigmentación premium': 120, '1ª zona': 10, '2ª zona': 20, '3ª zona': 30, '4ª zona': 40 };
  const t = c.tratamiento.toLowerCase();
  const k = Object.keys(DUR).find(n => t.indexOf(n) === 0);
  return k ? DUR[k] : 60;
}

function atender(body) {
  const accion = body.accion;                   // 'reserva' | 'pagada'
  const c = limpiar(body.cita);
  if (!c.nombre || !c.tratamiento || !c.fecha || !c.hora) return { ok: false, error: 'datos incompletos' };
  const centro = Session.getEffectiveUser().getEmail();
  const res = { ok: true, centro: false, clienta: false, evento: false };

  if (accion === 'reserva') {
    if (!primeraVez(['r', c.telefono, c.fecha, c.hora, c.tratamiento].join('|'))) return { ok: true, duplicada: true };
    const etiqueta = c.origen === 'online' ? 'web (pendiente de pago online)' : (c.bono ? 'web · bono ' + c.bono : 'web · pago en el centro');
    try {
      const ini = Utilities.parseDate(c.fecha + ' ' + c.hora, 'Europe/Madrid', 'yyyy-MM-dd HH:mm');
      const fin = new Date(ini.getTime() + duracionDe(c) * 60000);
      CalendarApp.getDefaultCalendar().createEvent('Reserva: ' + c.tratamiento + ' — ' + c.nombre, ini, fin, {
        description: 'Cliente: ' + c.nombre + '\nTeléfono: ' + (c.telefono || '—') + '\nEmail: ' + (c.email || '—') +
                     '\nOrigen: ' + etiqueta + '\nComentarios: ' + (c.comentarios || '—') });
      res.evento = true;
    } catch (err) { res.error_evento = String(err.message || err).slice(0, 80); }
    res.centro = enviar(centro, correoCentro(c, 'recibida'), emailValido(c.email) ? c.email : null);
    if (c.origen === 'centro' && emailValido(c.email)) res.clienta = enviar(c.email, correoClienta(c, 'recibida'));
    return res;
  }

  if (accion === 'pagada') {
    if (!primeraVez(['p', body.cs || '', c.telefono, c.fecha, c.hora].join('|'))) return { ok: true, duplicada: true };
    const to = emailValido(body.to) ? String(body.to).trim().toLowerCase() : c.email;
    res.centro = enviar(centro, correoCentro(c, 'pagada'), emailValido(to) ? to : null);
    if (emailValido(to)) res.clienta = enviar(to, correoClienta(c, 'pagada'));
    return res;
  }
  return { ok: false, error: 'accion desconocida' };
}
