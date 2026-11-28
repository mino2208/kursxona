# Kursxona — o'quv markazi boshqaruv tizimi

Bu loyiha claude.ai suhbatida boshlangan va Claude Code'da davom ettirish uchun shu papkaga ko'chirilgan. Quyida o'sha suhbatning to'liq konteksti.

## Foydalanuvchi va ish uslubi

- Foydalanuvchi dasturlash o'qituvchisi; Ubuntu va git ishlatadi. **O'zbek tilida (lotin) yozadi — javoblarni o'zbek tilida bering.**
- Asosiy talab: "umuman kamchiliklari bo'lmasin". Har bir o'zgarishdan keyin `npm run lint`, `npm test`, `npm run build` va brauzerda (kompyuter + telefon o'lchami, tungi rejim, konsolda xato yo'qligi) tekshiring.
- UI matnlari va kod izohlari o'zbek tilida. Yangi matnlar ham shu uslubda bo'lsin.

## Qisqa tarix

1. Avval PostgreSQL ma'lumotlar bazasi sxemasi loyihalandi: **29 jadval, 6 modul** (org — tashkilot va xodimlar, edu — o'quv jarayoni, stu — o'quvchilar, ass — baholash, fin — moliya, crm — marketing va aloqa).
2. So'ng shu sxema asosida to'liq ishlaydigan **Vite + React** ilova qilindi (shu papka). Server yo'q: ma'lumotlar brauzerda saqlanadi, sxemaning barcha cheklovlari (NOT NULL, UNIQUE, FK, CHECK, CASCADE/RESTRICT) brauzerning o'zida tekshiriladi.
3. Eng so'nggi tuzatishlar: grafiklarda oy qisqartmalari (`MONTHS_SHORT`: Iyun/Iyul farqlanadi); demo ma'lumotlar iqtisodi qayta sozlandi (kurs narxlari, Aziza Qodirova foizli ish haqiga o'tdi, ijara) — 6 oylik natija demo qaysi kuni yaratilmasin foydada chiqadi.
4. ER-chizma (whiteboard) va `db/kursxona-schema.sql` tayyorlandi. SQL haqiqiy PostgreSQL'da (PGlite) tekshirilgan: 29 jadval, 53 FK, 10 ta ON DELETE CASCADE; ilovaning demo ma'lumotli eksporti ham xatosiz yuklanadi.

## Buyruqlar

```bash
npm install
npm run dev        # http://localhost:5173  (tarmoqdan: npm run dev -- --host)
npm test           # node --test tests/*.test.js — 66 ta test (52 tasi server; kursxona_test* bazalari avtomatik)
npm run lint       # ESLint: React + React Hooks (v7) qoidalari
npm run build      # dist/
npm run preview    # build'ni tekshirish (http://localhost:4173)
```

Node 20+ kerak (react-router 7 talabi).

### Server (backend)

```bash
npm run server     # node server/index.js — API + dist/ bitta portda: http://localhost:8080
npm start          # build + server
npm run dev:server # Vite (5173) server rejimida, /api → localhost:8080 (server alohida ishlab turishi kerak)
npm run cli -- yordam   # holat | demo | import f.json | export f.json | parol +998... (server to'xtatilgan holda)
npm run deploy     # bash deploy/install.sh — build + systemd foydalanuvchi xizmati (8080) + kunlik zaxira taymeri
npm run backup     # bash scripts/backup.sh — pg_dump → backups/pg/ (14 kun)
```

### Ishga tushirilgan holat (noutbuk — server)

- O'rnatilgan: `~/.config/systemd/user/kursxona.service` (Restart=always, 0.0.0.0:8080), `kursxona-backup.timer` (har kuni 21:00, Persistent). Linger yoqilgan — kompyuter yoqilishi bilan ishlaydi.
- Boshqarish: `systemctl --user status|restart|stop kursxona`, jurnal: `journalctl --user -u kursxona -f`. Kod o'zgarsa: `npm run deploy` (qayta build + restart). CLI ishlatishdan oldin: `systemctl --user stop kursxona`.
- Tarmoqdan: `http://admin.local:8080` (mDNS, o'zgarmaydi) yoki IP (Wi-Fi qayta ulanganda o'zgaradi). Ubuntu'da `ufw` faol — kerak bo'lsa `sudo ufw allow 8080/tcp`.
- Tiklash (pg_dump): `systemctl --user stop kursxona && pg_restore --clean --if-exists --no-owner -d kursxona_app backups/pg/<fayl>.dump && systemctl --user start kursxona`.
- Sahifalarga CSP sarlavhasi (`server/http.js` → `contentSecurityPolicy`): faqat o'z skriptlari; index.html ichki skripti SHA-256 bilan.

- PostgreSQL 18, lokal unix socket, peer autentifikatsiya (rol `mayor`, parolsiz). Bazalar: **`kursxona_app`** (ilova), **`kursxona_test`** (testlar har safar `public` sxemani tozalaydi).
- ⚠️ `kursxona` nomli baza foydalanuvchining **eski, boshqa loyihasi** (postgres egaligida, 10 jadval) — unga tegmang.
- `server/pg.js` — sxemani `schema.js` + `sql.js` dan yaratadi (FK'lar `DEFERRABLE INITIALLY DEFERRED`), `app_meta` (schema_version, meta, seq), yuklash, `diffState` → `writeDiff` (o'zgargan qatorlar bitta SQL tranzaksiyada), `writeFull` (import/demo). Vaqtlar UTC'da.
- `server/engine.js` — o'sha `store.js` + `logic/*` serverda; `run(actorId, fn)` navbat bilan bajaradi, PG xato bersa `restoreState` bilan orqaga qaytaradi; `runExclusive` — import/demo.
- `store.js` da `setPersistence(adapter)`, `loadState`, `restoreState` — brauzerda IndexedDB, serverda PG adapteri.
- Bitta bazada bitta jarayon: server/CLI `pg_try_advisory_lock` oladi (server holatni xotirada ushlaydi).
- Migratsiyalar: `server/pg.js` → `MIGRATIONS` (v2: `app_sessions`). Eskilarini o'zgartirmang, yangi versiya qo'shing.
- `server/auth.js` — `GET /api/session`, `POST /api/login|logout|setup`. Sessiya: httpOnly `kx_session` kuki (SameSite=Lax, https'da Secure), bazada token SHA-256 xeshi, 30 kun (sirpanuvchi). Limit: telefon bo'yicha 5 xato/15 daq, IP bo'yicha 30 (urinish tekshiruvdan OLDIN sanaladi). Lokal proksi orqali kelsa IP `CF-Connecting-IP`/`X-Forwarded-For` dan.
- `server/password.js` — scrypt (`scrypt$N$r$p$salt$hash`); eski `sha256$300$…` qabul qilinadi va kirishda yangilanadi. `logic/auth.js` → `setPasswordHasher` (serverda scrypt, brauzerda sha256).
- CSRF: o'zgartiruvchi `/api/*` so'rovlarda `Origin` Host bilan mos bo'lishi shart + faqat `application/json`.
- `server/visibility.js` — kim nimani ko'radi: admin/«all_branches» — hammasi; filial xodimi — o'z filiali (+ shu filial o'quvchilari o'qiydigan guruhlar); o'qituvchi (`own_groups_only`) — o'z guruhlari (+ o'rniga dars o'tgan guruhlar) va ularning o'quvchilari; o'quvchi (faqat `cabinet`) — faqat o'ziniki. Moliya/ish haqi/xarajat/lid/jurnal faqat ruxsat bo'lsa. Hech kimga `password_hash`; `telegramToken` faqat `settings` ruxsatiga. Uy vazifasi **darsga** (`lesson_id`) bog'langan. Test: ko'rinadigan qatorlar ko'rinmaydiganlarga FK orqali ishora qilmasligi shart.
- `server/stream.js` — `GET /api/events` (SSE, gzip): `snapshot` → `diff` (har ulanish uchun oxirgi yuborilgan holat bilan solishtiriladi) → `logout` (sessiya bekor/bloklangan). Ping 25 s.
- Frontend server rejimi: `src/lib/mode.js` (`SERVER_MODE` — server `index.html` ga `<meta name="kursxona-server">` qo'shadi), `src/db/remote.js` (api, sessiya, EventSource, qayta ulanish), `store.applyRemote`, `store.setReadOnly` (yozuvlar serverga o'tkazilguncha brauzerda yozish taqiqlangan). `Auth.login` endi ikkala rejimda Promise qaytaradi. Darslarni kunlik yaratish server rejimida serverda (`index.js` maintenance).
- **Yozuvlar — faqat buyruqlar orqali.** `src/commands/index.js` (47 ta: `allow(ctx,args)` + `run(args,ctx)`), sahifalar `src/db/actions.js` dagi `exec(nom, args)`, `saveRow`, `deleteRow`, `changeOwnPassword` ni chaqiradi (Promise). Lokal rejimda o'sha buyruq brauzerda, serverda `POST /api/cmd` (`server/commands.js`). Yangi yozuv amali = yangi buyruq; sahifada `insert/update/transaction` ishlatmang (server rejimida `setReadOnly` xato beradi).
- Server qo'shimcha tekshiruvi `verifyScope`: o'zgargan har qator (va FK'lari) foydalanuvchiga ko'rinadigan bo'lishi shart; sozlamalar faqat `settings.update`. Huquqni oshirishga qarshi: admin bo'lmagan xodim o'zida yo'q ruxsatli rolni bera/o'zgartira olmaydi (`cabinet`, `own_groups_only` — cheklovchi, hisobga olinmaydi). «Kim bajardi» maydonlari (`received_by`, `created_by`, `marked_by`, `checked_by`) sessiyadan.
- Buyruq javobi `{ result, seq }`; brauzer `waitForSeq` bilan natija SSE orqali kelguncha kutadi (keyin yangi yozuv sahifasiga o'tish xavfsiz). Parol almashtirilsa sessiyalar yopiladi (`ctx.after({revokeUser})`). Telegram — `POST /api/telegram/send` (token brauzerga berilmaydi; boshqalarga `settings.telegramConfigured`).
- `server/admin.js` (faqat `*` admin): `POST /api/admin/backup {format: json|sql|schema}` (JSON — parol xeshlari bilan to'liq), `/api/admin/restore {data}`, `/api/admin/demo`, `/api/admin/wipe {confirm:"O'CHIRISH"}`; tizim bo'sh bo'lsa `/api/setup/demo`, `/api/setup/restore`. Har biridan oldin avto-zaxira `backups/avto-*.json` (oxirgi 30 ta, `BACKUP_DIR`), keyin barcha sessiyalar yopiladi (`hub.logoutAll`). Sozlamalar/Setup sahifalari server rejimida shularni chaqiradi (`src/db/actions.js`).
- Testlar: `tests/helpers/pgtest.js` — har test fayliga alohida baza (`kursxona_test`, `kursxona_test_auth`), node --test fayllarni parallel ishlatadi.
- Bosqichlar: 1) asos ✅ 2) kirish/sessiya ✅ 3) ruxsat bo'yicha o'qish + jonli yangilanish ✅ 4) yozuvlar server buyruqlari orqali ✅ 5) zaxira/tiklash/demo/tozalash serverda ✅ 6) systemd, pg_dump zaxira, tarmoqdan kirish ✅

## Arxitektura

- `src/db/schema.js` — 29 jadval ta'rifi ("nom|tur|bayroqlar|yorliq" DSL), `ENUMS`, `ENUM_LABELS`, `CHECKS`, `UNIQUE_MSG`, `TABLES`, `REFS`, `TABLE_ORDER` (FK bo'yicha topologik tartib). PostgreSQL sxemasining aynan nusxasi — sxemani o'zgartirsangiz `db/kursxona-schema.sql` ni ham `src/db/sql.js` orqali qayta yarating.
- `src/db/store.js` — o'zgarmas (immutable) xotira bazasi: `transaction()` (xatoda rollback), `insert/update/updateWhere/remove/removeWhere`, `blockersOf`, `setMeta`, `updateSettings`, `exportData/importData`, audit jurnali (5000 dan oshsa 4000 tagacha qisqaradi, parol xeshi yozilmaydi). Xatolar — `DbError` (`field`, `code`) bilan, o'zbekcha xabar.
- `src/db/persist.js` — saqlash: IndexedDB (`t:<jadval>`, `meta`, `seq` kalitlari) → localStorage → xotira; kechiktirilgan yozish; `BroadcastChannel` bilan bir nechta oyna sinxroni.
- `src/db/hooks.js`, `src/db/lookups.js` — `useSyncExternalStore` asosidagi hooklar (`useTable`, `useMeta`, `useScope` — filial va o'qituvchi bo'yicha cheklash).
- `src/db/seed.js` — demo ma'lumotlar (deterministik tasodif, bugungi sanaga nisbatan) va toza boshlash. `DEMO_ACCOUNTS` shu yerda.
- `src/db/sql.js` — PostgreSQL eksport: `schemaSQL`, `dataSQL`, `foreignKeysSQL`, `fullSQL`.
- `src/logic/` — React'siz biznes mantiq:
  - `finance.js` — to'lovlarni FIFO taqsimlash (avval ko'rsatilgan hisob, ortig'i umumiy), balans = to'lovlar − hisoblar, oylik hisob yaratish (kunlar bo'yicha proratsiya, 1000 ga yaxlitlash, chegirma).
  - `academic.js` — darslarni 28 kun oldinga yaratish (`LESSON_HORIZON_DAYS`, `meta.lessonsUntil`), xona/o'qituvchi to'qnashuvi, guruh sig'imi, davomat, sertifikat raqami `KX-YYYY-NNNN`.
  - `salary.js` — ish haqi: belgilangan (fixed), foizli (guruhning to'langan tushumidan), soatbay.
  - `crm.js` — lid tarixi, lid → o'quvchi, xabarnomalar (ilova ichida, Telegram Bot API, SMS `sms:` havolasi orqali).
  - `auth.js` — sof JS SHA-256 parol xeshi (`sha256$300$salt$hash`), kirish, oxirgi administratorni himoya qilish.
- `src/lib/` — `dates.js` (lokal ISO sanalar — UTC xatolaridan saqlaydi), `format.js` (so'm, sana, telefon), `permissions.js` (`hasPerm`; maxsus kalitlar: `*`, `all_branches`, `own_groups_only`, `cabinet`), `sha256.js`, `download.js`, `theme.js`.
- `src/context/` — `UI.jsx` (toast, tasdiqlash oynasi), `Auth.jsx` (sessiya: localStorage `kursxona:session`, filial `kursxona:branch`; mavzu `kursxona:theme`).
- `src/components/` — `Layout` (yon menyu, Ctrl+K qidiruv, filial tanlash, bildirishnomalar), `DataTable` (qidiruv, saralash, sahifalash, CSV, telefonda kartochka), `Modal`, `Form`, `Charts`, `ui`.
- `src/forms/`, `src/pages/` — oynalar va sahifalar (HashRouter, lazy yuklash). `src/nav.js` — menyu va ruxsatlar.
- `src/styles/app.css` — dizayn tizimi: oq/qora (#14110f) + ultramarin (#1d2bd8), modul ranglari, Spectral (sarlavhalar) + Inter, raqamlar uchun JetBrains Mono. Tungi rejim `data-theme`. Moslashuv: ≤1024px yon menyu tortma, ≤640px jadval → kartochka, oynalar pastdan chiqadi. "Bugungi taxta" (xonalar vaqt chizig'i) — bosh sahifaning asosiy elementi.

## Konventsiyalar

- Har bir yozish `transaction()` ichida; foydalanuvchiga ko'rinadigan xatolar o'zbekcha.
- Pul — so'mda, `fmtMoney`; sanalar faqat `lib/dates.js` orqali.
- React 19 + `eslint-plugin-react-hooks` v7: effekt ichida `setState` o'rniga render paytida "oldingi qiymat" bilan sinxronlash usuli ishlatilgan — lint toza turishi shart.
- Yangi biznes qoidaga `tests/logic.test.js` ga test qo'shing.

## Demo hisoblar (demo rejimda kirish sahifasida bir bosishda kiriladi)

| Rol | Telefon | Parol |
|---|---|---|
| Administrator (Dilshod Karimov) | +998 90 000 00 01 | admin123 |
| Menejer | +998 90 000 00 02 | menejer123 |
| Kassir | +998 90 000 00 03 | kassir123 |
| O'qituvchi (Jasur Toshmatov) | +998 90 000 00 04 | ustoz123 |
| O'quvchi (Asilbek Olimov) | +998 90 000 00 10 | talaba123 |

## Cheklovlar (ma'lum)

- Ma'lumotlar har bir brauzerda alohida. Zaxira: Sozlamalar → JSON; PostgreSQL uchun: Sozlamalar → .sql eksport.
- Telegram bot tokeni brauzerda saqlanadi; SMS — telefonning SMS ilovasi orqali (shlyuz yo'q).
- Serverda tekshiruv yo'q — bir nechta xodim bitta bazada ishlashi uchun backend kerak.

## Keyingi qadam (taklif qilingan)

Node.js + PostgreSQL server: `db/kursxona-schema.sql` asosida API (autentifikatsiya, filial/rol bo'yicha ruxsatlar, hozirgi `src/logic/*` qoidalarini serverga ko'chirish), frontend `store.js` ni API bilan almashtirish, so'ng joylashtirish. Boshlashdan oldin foydalanuvchi bilan kelishib oling.

## Havolalar (claude.ai)

- Jonli demo: https://claude.ai/artifact/RXs7HVff8RxwsrDH8LAyBe
- SQL chizmasi (whiteboard): https://claude.ai/artifact/Te67mbEPFXu7L8wdr3VgLY
- Ma'lumotlar bazasi sxemasi hujjati: https://claude.ai/artifact/5spVKhfJoDcxCmNkb13zHh
