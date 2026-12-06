// Backend Espacio Carús (Render) · versión 06/12/2026
// - Correo a la clienta con el diseño de Carús: «Hemos recibido tu reserva» (centro/bono) o «reservada y pagada» (Stripe).
// - Aviso aparte al centro con todos los datos.
// - Seguridad: datos escapados, límite de envíos por IP, sin envíos duplicados, sin /test-mail abierto,
//   y el correo de pago solo con un identificador de Stripe válido (y comprobado en Stripe si hay STRIPE_SECRET_KEY).
// - Correos y evento de Google Calendar: los hace el script de Google (Apps Script) de la cuenta del centro.
require('dotenv').config();
const express = require('express');
const cors = require('cors');
const { limpiar, emailValido } = require('./correo');

// Los correos y el evento del calendario los hace un script de Google (Apps Script «Correo reservas Carús»)
// en la cuenta espaciocarus@gmail.com: no usa claves que caduquen. Pega aquí la URL /exec de su implementación.
const SCRIPT_URL = (process.env.APPS_SCRIPT_URL || 'https://script.google.com/macros/s/AKfycbwmzUIpu89tT7SuKbpQM1StY_3y9-fN1vog9K3P97RcVJZy20BIxQx533RWoedepW93/exec').trim();
async function llamarScript(datos) {
  const r = await fetch(SCRIPT_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(datos), redirect: 'follow' });
  const t = await r.text();
  try { return JSON.parse(t); } catch (e) { return { ok: false, error: 'respuesta no válida (' + r.status + ')' }; }
}

const app = express();
app.set('trust proxy', 1); // Render va detrás de un proxy: así req.ip es la IP real
app.use(cors({ origin: [/^https:\/\/(www\.)?espaciocarus\.com$/, /^https:\/\/[a-z0-9-]+\.netlify\.app$/, /^http:\/\/localhost(:\d+)?$/] }));
app.use(express.json({ limit: '10kb' }));
app.use((req, _res, next) => { console.log('REQ', req.method, req.path); next(); });

app.get('/', (_req, res) => res.send('Backend Espacio Carus ✅ (06/12/2026)'));
app.get('/health', (_req, res) => res.json({ ok: true }));
// Diagnóstico: ¿responde el script de Google que manda los correos?
app.get('/estado', async (_req, res) => {
  let script_ok = false, error = null;
  try { const r = await fetch(SCRIPT_URL, { redirect: 'follow' }); const j = await r.json(); script_ok = !!j.ok; }
  catch (err) { error = String(err.message || err).slice(0, 80); }
  res.json({ version: '06/12/2026 (Apps Script)', script_ok, error });
});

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
  llamarScript({ accion: 'reserva', cita: c })
    .then(r => console.log('[SCRIPT] reserva', JSON.stringify(r)))
    .catch(e => console.error('SCRIPT ERROR', e.message));
});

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
    const r = await llamarScript({ accion: 'pagada', cita: c, to, cs });
    console.log('[SCRIPT] pagada', JSON.stringify(r));
  } catch (e) { console.error('CONF ERROR', e.message); }
});

app.get('/api/ocupacion', (_req, res) => res.json({ booked: [] })); // ya no se usa (la web mira Supabase)

app.use((req, res) => res.status(404).json({ ok: false, error: 'Ruta no encontrada' }));

const PORT = process.env.PORT || 4000;
if (require.main === module) app.listen(PORT, () => console.log('Servidor Carús en puerto', PORT));
module.exports = app;
