// Backend Espacio Carús (Render) · versión 06/12/2026
// - Correo a la clienta con el diseño de Carús: «Hemos recibido tu reserva» (centro/bono) o «reservada y pagada» (Stripe).
// - Aviso aparte al centro con todos los datos.
// - Seguridad: datos escapados, límite de envíos por IP, sin envíos duplicados, sin /test-mail abierto,
//   y el correo de pago solo con un identificador de Stripe válido (y comprobado en Stripe si hay STRIPE_SECRET_KEY).
// - Evento en Google Calendar con la duración real del tratamiento.
require('dotenv').config();
const express = require('express');
const cors = require('cors');
const { google } = require('googleapis');
const { limpiar, emailValido, correoClienta, correoCentro } = require('./correo');

const app = express();
app.set('trust proxy', 1); // Render va detrás de un proxy: así req.ip es la IP real
app.use(cors({ origin: [/^https:\/\/(www\.)?espaciocarus\.com$/, /^https:\/\/[a-z0-9-]+\.netlify\.app$/, /^http:\/\/localhost(:\d+)?$/] }));
app.use(express.json({ limit: '10kb' }));
app.use((req, _res, next) => { console.log('REQ', req.method, req.path); next(); });

app.get('/', (_req, res) => res.send('Backend Espacio Carus ✅ (06/12/2026)'));
app.get('/health', (_req, res) => res.json({ ok: true }));
// Diagnóstico sin datos sensibles: ¿funciona el permiso de Google (Gmail/Calendar)?
app.get('/estado', async (_req, res) => {
  const faltan = ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_REFRESH_TOKEN', 'EMAIL_USER'].filter(k => !(process.env[k] || '').trim());
  let google_ok = false, error = null;
  try { await googleAuth().getAccessToken(); google_ok = true; }
  catch (e) { error = String((e.response && e.response.data && e.response.data.error) || e.message || e).slice(0, 80); }
  res.json({ version: '06/12/2026', faltan, google_ok, error });
});

// ---------------------------------------------------------------- Google (Gmail + Calendar)
function googleAuth() {
  const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN } = process.env;
  const oAuth2 = new google.auth.OAuth2(GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, 'https://developers.google.com/oauthplayground');
  oAuth2.setCredentials({ refresh_token: (GOOGLE_REFRESH_TOKEN || '').trim() });
  return oAuth2;
}
const CENTRO = () => (process.env.EMAIL_USER || '').trim();
const b64 = s => Buffer.from(s, 'utf8').toString('base64').replace(/.{76}/g, '$&\r\n');

async function sendMail({ to, subject, html, texto, replyTo }) {
  const gmail = google.gmail({ version: 'v1', auth: googleAuth() });
  const limite = 'carus' + Date.now().toString(36);
  const msg = [
    `From: "Espacio Carús" <${CENTRO()}>`,
    `To: ${to}`,
    replyTo ? `Reply-To: ${replyTo}` : null,
    `Subject: =?utf-8?B?${Buffer.from(subject, 'utf8').toString('base64')}?=`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${limite}"`,
    '',
    `--${limite}`, 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', b64(texto || ''),
    `--${limite}`, 'Content-Type: text/html; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', b64(html),
    `--${limite}--`, '',
  ].filter(l => l !== null).join('\r\n');
  const raw = Buffer.from(msg).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  await gmail.users.messages.send({ userId: 'me', requestBody: { raw } });
  console.log('[MAIL] enviado:', subject.slice(0, 60));
}

// Duración (min) por tratamiento, para el evento del calendario. Si no está, 60.
const DURACION = {
  'diatermia facial': 60, 'electropen': 60, 'peeling': 45, 'hidroinfusión': 60, 'kinesiología facial': 60, 'higiene facial': 60,
  'hialuronic pen': 50, 'drenaje linfático facial': 45, 'masaje tuina': 60, 'cromoterapia y mascarilla': 15, 'método osira': 75,
  'diatermia corporal': 60, 'post quirúrgico': 60, 'maderoterapia completa': 60, 'drenaje linfático': 60, 'masaje relajante': 50,
  'masaje brasileño reductor abdomen': 60, 'masaje brasileño reductor piernas': 60, 'detox body': 45, 'oligocheck': 15,
  'micropigmentación premium': 120, '1ª zona': 10, '2ª zona': 20, '3ª zona': 30, '4ª zona': 40,
};
function duracionDe(c) {
  if (c.duracion) return c.duracion;
  const t = c.tratamiento.toLowerCase();
  const k = Object.keys(DURACION).find(n => t.startsWith(n));
  return k ? DURACION[k] : 60;
}
const hhmm = min => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

async function createCalendarEvent(c, etiqueta) {
  const calendar = google.calendar({ version: 'v3', auth: googleAuth() });
  const [h, m] = c.hora.split(':').map(Number);
  const fin = hhmm(Math.min(h * 60 + m + duracionDe(c), 23 * 60 + 59));
  await calendar.events.insert({
    calendarId: process.env.CALENDAR_ID || 'primary',
    requestBody: {
      summary: `Reserva: ${c.tratamiento} — ${c.nombre}`,
      description: `Cliente: ${c.nombre}\nTeléfono: ${c.telefono || '—'}\nEmail: ${c.email || '—'}\nOrigen: ${etiqueta}\nComentarios: ${c.comentarios || '—'}`,
      start: { dateTime: `${c.fecha}T${c.hora}:00`, timeZone: 'Europe/Madrid' },
      end: { dateTime: `${c.fecha}T${fin}:00`, timeZone: 'Europe/Madrid' },
    },
  });
}

// ---------------------------------------------------------------- Protección contra abusos
const visto = new Map();             // clave -> momento (evita correos duplicados)
const porIp = new Map();             // ip -> [momentos] (máx. 6 reservas por hora y IP)
function yaEnviado(clave) {
  const ahora = Date.now();
  for (const [k, t] of visto) if (ahora - t > 24 * 3600e3) visto.delete(k);
  if (visto.has(clave)) return true;
  visto.set(clave, ahora); return false;
}
function demasiadas(ip) {
  const ahora = Date.now();
  const lista = (porIp.get(ip) || []).filter(t => ahora - t < 3600e3);
  lista.push(ahora); porIp.set(ip, lista);
  return lista.length > 6;
}
const valida = c => c.nombre && c.tratamiento && c.fecha && c.hora;

// ---------------------------------------------------------------- Reserva desde la web
// origen 'centro' (paga en el centro o con bono) u 'online' (va a pagar con Stripe)
app.post('/reservar', (req, res) => {
  const c = limpiar(req.body);
  if (!valida(c)) return res.status(400).json({ ok: false, error: 'Parametros incompletos' });
  if (demasiadas(req.ip)) return res.status(429).json({ ok: false, error: 'Demasiadas reservas seguidas' });
  res.status(202).json({ ok: true });
  if (yaEnviado(['r', c.telefono, c.fecha, c.hora, c.tratamiento].join('|'))) return;
  (async () => {
    const etiqueta = c.origen === 'online' ? 'web (pendiente de pago online)' : (c.bono ? 'web · bono ' + c.bono : 'web · pago en el centro');
    try { await createCalendarEvent(c, etiqueta); } catch (e) { console.error('CAL ERROR', e.message); }
    try { await sendMail({ to: CENTRO(), replyTo: emailValido(c.email) ? c.email : null, ...aCorreo(correoCentro(c, 'recibida')) }); } catch (e) { console.error('MAIL CENTRO ERROR', e.message); }
    // La clienta recibe su correo ahora solo si paga en el centro; si paga online, cuando Stripe confirme el pago.
    if (c.origen === 'centro' && emailValido(c.email)) {
      try { await sendMail({ to: c.email, ...aCorreo(correoClienta(c, 'recibida')) }); } catch (e) { console.error('MAIL CLIENTA ERROR', e.message); }
    }
  })();
});
const aCorreo = m => ({ subject: m.asunto, html: m.html, texto: m.texto });

// ---------------------------------------------------------------- Vuelta de Stripe (reservas-ok.html)
async function sesionStripe(id) {
  const key = (process.env.STRIPE_SECRET_KEY || '').trim();
  if (!key) return null;                      // sin clave: no se puede comprobar
  const r = await fetch('https://api.stripe.com/v1/checkout/sessions/' + encodeURIComponent(id), { headers: { Authorization: 'Bearer ' + key } });
  if (!r.ok) return { pagada: false };
  const s = await r.json();
  return { pagada: s.payment_status === 'paid', email: (s.customer_details && s.customer_details.email) || '' };
}

app.post('/api/confirmacion', async (req, res) => {
  const { estado, cs_id } = req.body || {};
  const c = limpiar(req.body && req.body.cita);
  // Solo vueltas de pago correctas y una sola vez por pago. Si Stripe manda el identificador de sesión
  // (cs_live_… / cs_test_…) y hay STRIPE_SECRET_KEY, se comprueba en Stripe que está pagado.
  const cs = /^cs_(live|test)_[A-Za-z0-9]{10,}$/.test(cs_id || '') ? cs_id : '';
  if (estado !== 'succeeded' || !valida(c)) return res.json({ ok: true });
  if (demasiadas(req.ip) || yaEnviado(cs ? 'cs|' + cs : ['p', c.telefono, c.fecha, c.hora].join('|'))) return res.json({ ok: true });
  res.json({ ok: true });
  try {
    const s = cs ? await sesionStripe(cs) : null;
    if (s && !s.pagada) { console.log('[STRIPE] sesión no pagada, no se envía', cs.slice(0, 12)); return; }
    const to = s && emailValido(s.email) ? s.email : c.email;   // si Stripe lo confirma, se usa el email del pago
    await sendMail({ to: CENTRO(), replyTo: emailValido(to) ? to : null, ...aCorreo(correoCentro(c, 'pagada')) });
    if (emailValido(to)) await sendMail({ to, ...aCorreo(correoClienta(c, 'pagada')) });
  } catch (e) { console.error('CONF ERROR', e.message); }
});

// Prueba de correo: solo con la clave TEST_KEY (variable de entorno) y solo al correo del centro
app.get('/test-mail', async (req, res) => {
  const k = (process.env.TEST_KEY || '').trim();
  if (!k || req.query.clave !== k) return res.status(404).json({ ok: false });
  try {
    const demo = limpiar({ nombre: 'Prueba', tratamiento: 'Higiene facial', fecha: new Date().toISOString().slice(0, 10), hora: '10:00', telefono: '600000000', email: CENTRO() });
    await sendMail({ to: CENTRO(), ...aCorreo(correoClienta(demo, req.query.tipo === 'pagada' ? 'pagada' : 'recibida')) });
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ ok: false, error: String(e.message || e) }); }
});

app.get('/api/ocupacion', (_req, res) => res.json({ booked: [] })); // ya no se usa (la web mira Supabase)

app.use((req, res) => res.status(404).json({ ok: false, error: 'Ruta no encontrada' }));

const PORT = process.env.PORT || 4000;
if (require.main === module) app.listen(PORT, () => console.log('Servidor Carús en puerto', PORT));
module.exports = app;
