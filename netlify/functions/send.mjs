/**
 * Netlify Function: POST /api/send
 * Принимает заявку с сайта и создаёт сделку + контакт + примечание в amoCRM (API v4).
 *
 * Все настройки — в переменных окружения Netlify (Site configuration → Environment variables).
 * Токен хранится только на сервере и никогда не попадает в браузер.
 *
 *   AMO_SUBDOMAIN          поддомен аккаунта: visela (для visela.amocrm.ru)          — обязательно
 *   AMO_TOKEN              долгосрочный токен интеграции                              — обязательно
 *   AMO_DOMAIN             amocrm.ru (по умолчанию) или kommo.com
 *   AMO_PIPELINE_ID        ID воронки
 *   AMO_STATUS_ID          ID этапа
 *   AMO_RESPONSIBLE_ID     ID ответственного
 *   AMO_FIELD_STUDY_FORM   ID поля сделки «Форма обучения»
 *   AMO_FIELD_AGE          ID поля сделки «Возраст»
 *   AMO_FIELD_UNIVERSITY   ID поля сделки «Университет»
 *   AMO_FIELD_UTM_SOURCE / _MEDIUM / _CAMPAIGN / _CONTENT / _TERM   ID полей UTM
 */

const LEAD_NAME = 'Заявка с сайта: Work & Travel Германия';
const TAGS = ['Сайт', 'Work & Travel Германия'];
const STUDY_FORMS = ['Очная', 'Не очная'];
const UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'];

const env = (k) => (process.env[k] || '').trim();
const envId = (k) => {
  const n = parseInt(env(k), 10);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

const clean = (v, max = 150) =>
  String(v == null ? '' : v)
    .replace(/<[^>]*>/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);

// Простая защита от повторных отправок (best-effort: живёт, пока «тёплый» инстанс функции)
const recent = new Map();
function tooFrequent(ip) {
  const now = Date.now();
  for (const [k, t] of recent) if (now - t > 30000) recent.delete(k);
  if (recent.has(ip)) return true;
  recent.set(ip, now);
  return false;
}

async function amo(method, url, token, body) {
  const r = await fetch(url, {
    method,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await r.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch (_) {}
  return { status: r.status, data, text };
}

const HEADERS = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
const reply = (status, data) => new Response(JSON.stringify(data), { status, headers: HEADERS });

export const config = { path: '/api/send' };

export default async function handler(req, context) {
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ ok: false, error: 'method_not_allowed' }), {
      status: 405, headers: { ...HEADERS, Allow: 'POST' },
    });
  }

  let input = {};
  try { input = await req.json(); } catch (_) {}
  input = input && typeof input === 'object' ? input : {};

  // honeypot: боты заполняют скрытое поле — делаем вид, что всё ок
  if (input.website) return reply(200, { ok: true });

  const name = clean(input.name, 80);
  const phoneDigits = clean(input.phone, 25).replace(/\D/g, '');
  const studyForm = clean(input.study_form, 20);
  const age = parseInt(input.age, 10);
  const university = clean(input.university, 150);
  const page = clean(input.page, 500);
  const utmIn = input.utm && typeof input.utm === 'object' ? input.utm : {};
  const utm = {};
  UTM_KEYS.forEach((k) => { if (utmIn[k]) utm[k] = clean(utmIn[k], 200); });

  const errors = [];
  if (name.length < 2) errors.push('name');
  if (phoneDigits.length < 11 || phoneDigits.length > 15) errors.push('phone');
  if (!STUDY_FORMS.includes(studyForm)) errors.push('study_form');
  if (!(age >= 16 && age <= 40)) errors.push('age');
  if (university.length < 2) errors.push('university');
  if (errors.length) return reply(422, { ok: false, error: 'validation', fields: errors });

  const ip = (context && context.ip) || String(req.headers.get('x-nf-client-connection-ip') || req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'unknown';
  if (tooFrequent(ip)) return reply(429, { ok: false, error: 'too_many_requests' });

  const subdomain = env('AMO_SUBDOMAIN');
  const token = env('AMO_TOKEN');
  if (!subdomain || !token) {
    console.error('amoCRM is not configured: set AMO_SUBDOMAIN and AMO_TOKEN');
    return reply(500, { ok: false, error: 'not_configured' });
  }
  const base = `https://${subdomain}.${env('AMO_DOMAIN') || 'amocrm.ru'}/api/v4`;
  const phone = '+' + phoneDigits;

  // доп. поля сделки
  const cf = [];
  const addField = (id, value) => {
    if (id && value !== '' && value != null) cf.push({ field_id: id, values: [{ value }] });
  };
  addField(envId('AMO_FIELD_STUDY_FORM'), studyForm);
  addField(envId('AMO_FIELD_AGE'), age);
  addField(envId('AMO_FIELD_UNIVERSITY'), university);
  UTM_KEYS.forEach((k) => addField(envId('AMO_FIELD_' + k.toUpperCase()), utm[k]));

  const lead = {
    name: LEAD_NAME,
    _embedded: {
      contacts: [{
        first_name: name,
        custom_fields_values: [{ field_code: 'PHONE', values: [{ value: phone, enum_code: 'WORK' }] }],
      }],
      tags: TAGS.map((t) => ({ name: t })),
    },
  };
  if (cf.length) lead.custom_fields_values = cf;
  if (envId('AMO_PIPELINE_ID')) lead.pipeline_id = envId('AMO_PIPELINE_ID');
  if (envId('AMO_STATUS_ID')) lead.status_id = envId('AMO_STATUS_ID');
  if (envId('AMO_RESPONSIBLE_ID')) lead.responsible_user_id = envId('AMO_RESPONSIBLE_ID');

  try {
    const r = await amo('POST', `${base}/leads/complex`, token, [lead]);
    const leadId = r.data && r.data[0] && r.data[0].id;
    if (r.status < 200 || r.status >= 300 || !leadId) {
      console.error(`amoCRM leads/complex HTTP ${r.status}: ${r.text.slice(0, 1000)}`);
      recent.delete(ip);
      return reply(502, { ok: false, error: 'crm_error' });
    }

    // примечание со всеми данными анкеты — менеджер видит их даже без настроенных полей
    const lines = [
      'Заявка с сайта (Work & Travel Германия)',
      `Имя: ${name}`,
      `Телефон: ${phone}`,
      `Форма обучения: ${studyForm}`,
      `Возраст: ${age}`,
      `Университет: ${university}`,
      ...Object.entries(utm).map(([k, v]) => `${k}: ${v}`),
    ];
    if (page) lines.push(`Страница: ${page}`);

    const n = await amo('POST', `${base}/leads/${leadId}/notes`, token, [
      { note_type: 'common', params: { text: lines.join('\n') } },
    ]);
    if (n.status < 200 || n.status >= 300) {
      console.error(`amoCRM notes HTTP ${n.status} (lead ${leadId}): ${n.text.slice(0, 1000)}`);
    }

    return reply(200, { ok: true });
  } catch (e) {
    console.error('amoCRM request failed:', e && e.message);
    recent.delete(ip);
    return reply(502, { ok: false, error: 'crm_error' });
  }
}
