// Backend Espacio Carus NUEVO (limpio y comprobable)
require('dotenv').config();
const express = require('express');
const cors = require('cors');
const { google } = require('googleapis');

const app = express();
app.use(cors());
app.use(express.json());

// LOGS de cada petición (para verificar tráfico)
app.use((req, _res, next) => { console.log('REQ', req.method, req.originalUrl); next(); });

// --- Rutas básicas (para comprobar que está vivo) ---
app.get('/', (_req, res) => res.send('Backend Espacio Carus ✅ (nuevo)'));
app.get('/health', (_req, res) => res.json({ ok: true }));

// --- Gmail API (para email) ---
function gmailAuth() {
  const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN } = process.env;
  const oAuth2 = new google.auth.OAuth2(
    GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, 'https://developers.google.com/oauthplayground'
  );
  oAuth2.setCredentials({ refresh_token: GOOGLE_REFRESH_TOKEN });
  return oAuth2;
}
async function sendMail({ to, subject, html, ccBusiness = true }) {
  const auth = gmailAuth();
  const gmail = google.gmail({ version: 'v1', auth });
  const from = `"Espacio Carus" <${process.env.EMAIL_USER}>`;
  const headers = [
    `From: ${from}`,
    `To: ${to}`,
    ccBusiness ? `Cc: ${process.env.EMAIL_USER}` : null,
    'MIME-Version: 1.0',
    'Content-Type: text/html; charset=UTF-8',
    `Subject: =?utf-8?B?${Buffer.from(subject, 'utf8').toString('base64')}?=`,
  ].filter(Boolean);
  const raw = Buffer.from(`${headers.join('\n')}\n\n${html}`)
    .toString('base64').replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
  console.log('[MAIL] Enviando a', to);
  await gmail.users.messages.send({ userId: 'me', requestBody: { raw } });
  console.log('[MAIL] OK');
}
app.get('/test-mail', async (req, res) => {
  try {
    const to = (req.query.to || process.env.EMAIL_USER || '').trim();
    if (!to) return res.status(400).json({ ok:false, error:'Falta to o EMAIL_USER' });
    await sendMail({ to, subject: 'Prueba correo Espacio Carus', html: '<p>OK ✅</p>', ccBusiness:false });
    res.json({ ok:true });
  } catch (e) {
    console.error('TEST-MAIL ERROR', e);
    res.status(500).json({ ok:false, error: String(e.message || e) });
  }
});

// --- Google Calendar (zona horaria Madrid) ---
function gcalAuth() {
  const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN } = process.env;
  const oAuth2 = new google.auth.OAuth2(
    GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, 'https://developers.google.com/oauthplayground'
  );
  oAuth2.setCredentials({ refresh_token: GOOGLE_REFRESH_TOKEN });
  return oAuth2;
}
async function createCalendarEvent(cita) {
  const calendar = google.calendar({ version: 'v3', auth: gcalAuth() });
  const [h, m] = cita.hora.split(':').map(Number);
  const endH = String(h + 1).padStart(2, '0');
  const startLocal = `${cita.fecha}T${cita.hora}:00`;
  const endLocal   = `${cita.fecha}T${endH}:${String(m).padStart(2,'0')}:00`;
  const event = {
    summary: `Reserva: ${cita.tratamiento} — ${cita.nombre}`,
    description: `Cliente: ${cita.nombre}\nTeléfono: ${cita.telefono || '—'}\nOrigen: ${cita.origen}\nComentarios: ${cita.comentarios || '—'}`,
    start: { dateTime: startLocal, timeZone: 'Europe/Madrid' },
    end:   { dateTime: endLocal,   timeZone: 'Europe/Madrid' },
  };
  const calendarId = process.env.CALENDAR_ID || 'primary';
  await calendar.events.insert({ calendarId, requestBody: event });
}

// --- API útil mínima para tu front ---
const isValid = c => c && c.nombre && c.tratamiento && c.fecha && c.hora;
app.get('/api/ocupacion', (_req, res) => res.json({ booked: [] }));

app.post('/reservar', async (req, res) => {
  const cita = req.body || {};
  if (!isValid(cita)) return res.status(400).json({ ok:false, error:'Parametros incompletos' });
  // respuesta inmediata
  res.status(202).json({ ok:true });
  // trabajo en segundo plano
  (async () => {
    try {
      await createCalendarEvent(cita);
      if (cita.origen === 'centro') {
        const html = `<h3>Espacio Carus · Confirmación</h3>
        <p><b>Tratamiento:</b> ${cita.tratamiento}<br>
        <b>Fecha:</b> ${cita.fecha} <b>Hora:</b> ${cita.hora}<br>
        <b>Nombre:</b> ${cita.nombre} · <b>Tel:</b> ${cita.telefono || '—'}</p>`;
        await sendMail({ to: cita.email || process.env.EMAIL_USER, subject:'Reserva confirmada (pago en el centro)', html });
      }
    } catch(e){ console.error('BG ERROR', e); }
  })();
});

app.post('/api/confirmacion', async (req, res) => {
  const { estado, cita } = req.body || {};
  if (!isValid(cita)) return res.json({ ok:true });
  try {
    if (estado !== 'failed') {
      const html = `<h3>Espacio Carus · Confirmación</h3>
      <p><b>Tratamiento:</b> ${cita.tratamiento}<br>
      <b>Fecha:</b> ${cita.fecha} <b>Hora:</b> ${cita.hora}<br>
      <b>Nombre:</b> ${cita.nombre} · <b>Tel:</b> ${cita.telefono || '—'}</p>`;
      await sendMail({ to: cita.email || process.env.EMAIL_USER, subject:'Reserva confirmada', html });
    }
    res.json({ ok:true });
  } catch(e){ console.error('CONF ERROR', e); res.json({ ok:false }); }
});

// --- 404 (para ver si llega tráfico aunque la ruta no exista) ---
app.use('*', (req, res) => {
  console.log('404', req.method, req.originalUrl);
  res.status(404).json({ ok:false, error:'Ruta no encontrada', path:req.originalUrl });
});

// --- Arranque ---
const PORT = process.env.PORT || 4000;
app.listen(PORT, () => console.log('Servidor NUEVO en puerto', PORT));
