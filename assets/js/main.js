(function () {
  'use strict';

  // Куда отправлять заявку (серверная функция Vercel, которая передаёт данные в amoCRM)
  var ENDPOINT = '/api/send';

  var header = document.getElementById('header');
  var burger = document.getElementById('burger');
  var nav = document.getElementById('nav');
  var stickyCta = document.getElementById('stickyCta');
  var formSection = document.getElementById('form');

  document.getElementById('year').textContent = new Date().getFullYear();

  /* ---------- header & sticky CTA ---------- */
  var formVisible = false;
  function onScroll() {
    var y = window.scrollY;
    header.classList.toggle('is-scrolled', y > 20);
    stickyCta.classList.toggle('is-visible', y > window.innerHeight * 0.8 && !formVisible);
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  /* ---------- mobile menu ---------- */
  function setMenu(open) {
    nav.classList.toggle('is-open', open);
    document.body.classList.toggle('menu-open', open);
    burger.setAttribute('aria-expanded', String(open));
    burger.setAttribute('aria-label', open ? 'Закрыть меню' : 'Открыть меню');
  }
  burger.addEventListener('click', function () { setMenu(!nav.classList.contains('is-open')); });
  nav.addEventListener('click', function (e) { if (e.target.closest('a')) setMenu(false); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') setMenu(false); });

  /* ---------- reveal on scroll ---------- */
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) { en.target.classList.add('is-in'); io.unobserve(en.target); }
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
    document.querySelectorAll('.reveal').forEach(function (el) { io.observe(el); });

    new IntersectionObserver(function (entries) {
      formVisible = entries[0].isIntersecting;
      onScroll();
    }, { threshold: 0.15 }).observe(formSection);
  } else {
    document.querySelectorAll('.reveal').forEach(function (el) { el.classList.add('is-in'); });
  }

  /* ---------- phone mask (+7 по умолчанию, другие коды — свободный ввод) ---------- */
  var phone = document.getElementById('f-phone');
  function formatPhone(value) {
    var d = value.replace(/\D/g, '');
    if (!d) return '';
    if (d[0] === '8') d = '7' + d.slice(1);
    if (d[0] !== '7') return '+' + d.slice(0, 15);         // другие страны (998, 996, 992, 993...)
    d = d.slice(0, 11);
    var out = '+7';
    if (d.length > 1) out += ' (' + d.slice(1, 4);
    if (d.length >= 4) out += ')';
    if (d.length > 4) out += ' ' + d.slice(4, 7);
    if (d.length > 7) out += '-' + d.slice(7, 9);
    if (d.length > 9) out += '-' + d.slice(9, 11);
    return out;
  }
  phone.addEventListener('input', function () { phone.value = formatPhone(phone.value); });
  phone.addEventListener('focus', function () { if (!phone.value) phone.value = '+7'; });
  phone.addEventListener('blur', function () { if (phone.value === '+7') phone.value = ''; });

  /* ---------- UTM-метки ---------- */
  var UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'];
  var params = new URLSearchParams(location.search);
  try {
    UTM_KEYS.forEach(function (k) { if (params.get(k)) sessionStorage.setItem(k, params.get(k)); });
  } catch (e) { /* storage disabled */ }
  function getUtm() {
    var o = {};
    UTM_KEYS.forEach(function (k) {
      var v = params.get(k);
      try { v = v || sessionStorage.getItem(k); } catch (e) {}
      if (v) o[k] = v;
    });
    return o;
  }

  /* ---------- form ---------- */
  var form = document.getElementById('leadForm');
  var btn = document.getElementById('submitBtn');
  var statusEl = document.getElementById('formStatus');

  function fieldOf(el) { return el.closest('.field') || el.closest('.consent'); }
  function setInvalid(el, bad) { var f = fieldOf(el); if (f) f.classList.toggle('is-invalid', bad); }

  function validate() {
    var ok = true;
    var name = form.name.value.trim();
    var digits = form.phone.value.replace(/\D/g, '');
    var studyForm = form.querySelector('input[name="study_form"]:checked');
    var age = parseInt(form.age.value, 10);
    var uni = form.university.value.trim();

    var checks = [
      [form.name, name.length >= 2],
      [form.phone, digits.length >= 11 && digits.length <= 15],
      [form.querySelector('input[name="study_form"]'), !!studyForm],
      [form.age, age >= 16 && age <= 40],
      [form.university, uni.length >= 2],
      [form.consent, form.consent.checked]
    ];
    var firstBad = null;
    checks.forEach(function (c) {
      setInvalid(c[0], !c[1]);
      if (!c[1]) { ok = false; firstBad = firstBad || c[0]; }
    });
    if (firstBad) firstBad.focus({ preventScroll: false });
    return ok;
  }

  form.addEventListener('input', function (e) { setInvalid(e.target, false); });
  form.addEventListener('change', function (e) { setInvalid(e.target, false); });

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    statusEl.textContent = '';
    statusEl.classList.remove('is-error');
    if (!validate()) return;

    var payload = {
      name: form.name.value.trim(),
      phone: form.phone.value.trim(),
      study_form: form.querySelector('input[name="study_form"]:checked').value,
      age: parseInt(form.age.value, 10),
      university: form.university.value.trim(),
      website: form.website.value, // honeypot
      page: location.href,
      utm: getUtm()
    };

    btn.classList.add('is-loading');
    btn.disabled = true;

    fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    })
      .then(function (r) { return r.json().catch(function () { return { ok: false }; }); })
      .then(function (res) {
        if (!res || !res.ok) throw new Error(res && res.error ? res.error : 'send_failed');
        document.getElementById('formBody').hidden = true;
        document.getElementById('formSuccess').hidden = false;
        form.scrollIntoView({ behavior: 'smooth', block: 'center' });
        if (typeof window.ym === 'function' && window.YM_ID) window.ym(window.YM_ID, 'reachGoal', 'lead');
        if (typeof window.fbq === 'function') window.fbq('track', 'Lead');
        if (typeof window.gtag === 'function') window.gtag('event', 'generate_lead');
      })
      .catch(function () {
        statusEl.textContent = 'Не удалось отправить заявку. Попробуйте ещё раз или напишите нам в Instagram @visela_global.';
        statusEl.classList.add('is-error');
      })
      .finally(function () {
        btn.classList.remove('is-loading');
        btn.disabled = false;
      });
  });
})();
