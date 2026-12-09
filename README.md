# Visela Global — лендинг Work & Travel Германия

Статичный сайт (HTML/CSS/JS) + одна серверная функция Netlify для отправки заявок в amoCRM. PHP не нужен.

## Структура
```
index.html                    — страница (первый экран + форма)
assets/css/style.css          — стили (ПК / планшет ≤920px / телефон ≤600px)
assets/js/main.js             — меню, маска телефона, отправка формы на /api/send
assets/img/hero.jpg           — фото первого экрана
netlify/functions/send.mjs    — функция Netlify: создаёт сделку + контакт + примечание в amoCRM
netlify.toml                  — настройки Netlify
.env.example                  — список переменных окружения
```

## Деплой на Netlify
Функции НЕ работают при загрузке перетаскиванием (Netlify Drop) — деплойте через Git или CLI.

**Через GitHub:** залейте папку в репозиторий → Netlify → Add new project → Import from Git.
Build command — пусто, Publish directory — `.` (берётся из netlify.toml).

**Через CLI:** в папке проекта `npx netlify-cli deploy --prod` (при первом запуске — `link` к существующему проекту).

## Секреты (amoCRM)
Netlify → проект → **Project configuration → Environment variables → Add a variable**:
- `AMO_SUBDOMAIN` — поддомен аккаунта (`visela` для `visela.amocrm.ru`);
- `AMO_TOKEN` — долгосрочный токен; отметьте **Contains secret values**.
Scope — минимум **Functions**. Остальные переменные — по желанию, см. `.env.example`.

После добавления переменных: **Deploys → Trigger deploy → Deploy project** — без этого функция их не увидит.
Ошибки смотрите в **Logs → Functions → send**.

## Что создаётся в amoCRM
- **Сделка** «Заявка с сайта: Work & Travel Германия» с тегами «Сайт», «Work & Travel Германия»;
- **Контакт** с именем и телефоном, привязанный к сделке;
- **Примечание** со всеми ответами анкеты, UTM-метками и адресом страницы.

Если указать ID полей сделки (`AMO_FIELD_STUDY_FORM`, `AMO_FIELD_AGE`, `AMO_FIELD_UNIVERSITY`),
данные дополнительно запишутся в эти поля (тип полей — «Текст», для возраста можно «Число»).

## Защита
- токен только в переменных окружения Netlify, в браузер не попадает;
- скрытое поле-ловушка от ботов;
- серверная проверка всех полей;
- ограничение частоты отправки с одного IP (в пределах «тёплого» инстанса функции).

## Аналитика
Если на сайте подключены Яндекс.Метрика (`window.YM_ID`), Meta Pixel или Google Analytics —
при успешной отправке уходит цель `lead` / `Lead` / `generate_lead`.
