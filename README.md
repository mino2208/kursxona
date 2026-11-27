# Kursxona — o'quv markazini boshqarish tizimi

Vite + React ilova. Filiallar, xodimlar, kurslar, guruhlar, dars jadvali, davomat, uy vazifalari, imtihonlar, sertifikatlar, oylik hisoblar, to'lovlar, ish haqi, xarajatlar, lidlar va xabarnomalar — bitta tizimda, rollar bo'yicha.

Ma'lumotlar bazasi kechagi **Kursxona PostgreSQL sxemasi** (29 jadval) bilan bir xil: ilova NOT NULL, UNIQUE, FOREIGN KEY, CHECK va ON DELETE CASCADE qoidalarini o'zi tekshiradi, kerak bo'lganda hammasini `.sql` fayl qilib PostgreSQL ga ko'chirasiz.

## Ishga tushirish

Kerak: **Node.js 20 yoki yangiroq** (`node -v` bilan tekshiring).

```bash
npm install
npm run dev
```

Brauzerda oching: http://localhost:5173

Telefondan (bir Wi-Fi tarmog'ida) ochish uchun: `npm run dev -- --host` va terminalda chiqqan `Network:` manzilini oching.

Birinchi ochilganda tanlaysiz:

- **Demo ma'lumotlar bilan ko'rish** — 2 filial, 8 guruh, 50 o'quvchi, darslar, davomat, to'lovlar va qarzdorlar bugungi sanaga nisbatan yaratiladi;
- **O'z markazim bilan boshlash** — bo'sh baza, administrator hisobini o'zingiz yaratasiz;
- **Zaxira nusxadan tiklash** — avval olingan `.json` fayldan.

### Demo hisoblar

| Rol | Telefon | Parol |
|---|---|---|
| Administrator | +998 90 000 00 01 | admin123 |
| Menejer | +998 90 000 00 02 | menejer123 |
| Kassir | +998 90 000 00 03 | kassir123 |
| O'qituvchi | +998 90 000 00 04 | ustoz123 |
| O'quvchi (kabinet) | +998 90 000 00 10 | talaba123 |

Kirish sahifasida demo hisobni bossangiz, darhol shu rol bilan kirasiz.

## Nimalar bor

- **Bosh sahifa** — bugungi ko'rsatkichlar, xonalar bo'yicha «Bugungi taxta», qarzdorlar, bog'lanish kerak bo'lgan lidlar, tug'ilgan kunlar; o'qituvchi uchun — davomati belgilanmagan darslar va tekshiriladigan vazifalar.
- **Guruhlar** — jadval (xona va o'qituvchi band bo'lsa ogohlantiradi), o'quvchilar (sinov, faol, muzlatilgan, chiqqan), davomat jurnali, darslar, vazifalar, imtihonlar, moliya.
- **Darslar** — jadval bo'yicha 4 hafta oldinga avtomatik yaratiladi; o'rinbosar o'qituvchi, bekor qilish, davomat va mavzu.
- **O'quvchilar** — ota-onalar, guruhlar, balans, hisob va to'lovlar tarixi, davomat, baholar, sertifikatlar, shaxsiy kabinet.
- **Moliya** — oylik hisoblar (chegirma, oy o'rtasida qo'shilganlarga kunlar bo'yicha), to'lov qabul qilish (avtomatik eng eski qarzga), chek chop etish, ish haqi (belgilangan, tushumdan foiz, soatbay), xarajatlar, hisobotlar.
- **Lidlar** — taxta va jadval, qo'ng'iroq tarixi, keyingi bog'lanish, sinov darsi, bir tugma bilan o'quvchiga aylantirish.
- **Xabarnomalar** — SMS (telefondagi SMS ilovasi orqali), Telegram bot, ilova ichidagi xabarlar; qarzdorlarga eslatma.
- **Rollar va ruxsatlar** — har bir bo'lim uchun alohida ruxsat; o'qituvchi faqat o'z guruhlarini, o'quvchi faqat o'z kabinetini ko'radi.
- **Amallar jurnali** — kim, qachon, nimani o'zgartirgani.
- **Sozlamalar** — markaz ma'lumotlari, Telegram bot, zaxira nusxa (JSON), PostgreSQL uchun SQL eksport.
- Kompyuter, planshet va telefonga moslashgan; yorug' va qorong'i ko'rinish.

## Ma'lumotlar qayerda saqlanadi

Ma'lumotlar brauzerning ichki bazasida (**IndexedDB**) saqlanadi — server kerak emas, internet bo'lmasa ham ishlaydi. Bir nechta oynada ochilsa, o'zgarishlar avtomatik ulashinadi.

Muhim:

- Ma'lumotlar **shu kompyuter va shu brauzerda** turadi. Muntazam **Sozlamalar → Zaxira nusxa (JSON)** oling. Boshqa kompyuterga o'tishda shu fayldan tiklaysiz.
- Bir nechta xodim **turli kompyuterlardan bir vaqtda** ishlashi uchun server (backend) kerak. Buning uchun tayyor: **Sozlamalar → Sxema va ma'lumotlar (.sql)** — PostgreSQL ga to'g'ridan-to'g'ri yuklanadi:

  ```bash
  createdb kursxona
  psql -d kursxona -f kursxona-baza-YYYY-MM-DD.sql
  ```

- Zaxira fayllarda parollar xeshlangan holda saqlanadi, lekin faylni begonalarga bermang.

## Build va joylashtirish

```bash
npm run build      # natija: dist/ papkasi
npm run preview    # build'ni lokal tekshirish
```

`dist/` papkani istalgan statik hostingga qo'yish mumkin (GitHub Pages, Netlify, Vercel, oddiy Nginx). Marshrutlash `#/` orqali, shuning uchun serverda qo'shimcha sozlash kerak emas.

## Testlar

```bash
npm test
npm run lint
```

Ma'lumotlar qatlami va biznes mantiq tekshiriladi: cheklovlar, to'lovlarni taqsimlash, balans, jadval to'qnashuvlari, davomat, ish haqi, lid → o'quvchi, eksport/import va SQL. `npm run lint` — ESLint (React va React Hooks qoidalari).

## Telegram bot (ixtiyoriy)

1. Telegramda @BotFather → `/newbot` → tokenni oling.
2. **Sozlamalar → Telegram bot** ga tokenni kiriting va «Saqlash va tekshirish»ni bosing.
3. Ota-ona botga `/start` yozadi; uning chat ID raqamini ota-ona kartasiga kiriting (chat ID ni bilish uchun masalan @userinfobot dan foydalanish mumkin).
4. **Xabarnomalar** bo'limida Telegram xabarlarini yuboring.

Token faqat shu brauzerda saqlanadi.

## Loyiha tuzilmasi

```
src/
  db/          schema.js (29 jadval), store.js (tranzaksiya, cheklovlar, jurnal), persist.js (IndexedDB),
               seed.js (demo), sql.js (PostgreSQL eksport), hooks.js, lookups.js
  logic/       finance.js, academic.js, salary.js, crm.js, auth.js — biznes mantiq (React'siz)
  components/  Layout, DataTable, Modal, Form, Charts, ui
  forms/       To'lov, o'quvchi, guruh, xodim va boshqa oynalar
  pages/       Har bir bo'lim sahifasi
  styles/      app.css
tests/         logic.test.js (node --test)
db/            kursxona-schema.sql — bo'sh baza uchun PostgreSQL sxemasi (29 jadval, 53 FK)
```

## Ubuntu'da Node.js o'rnatish (agar eski bo'lsa)

```bash
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.1/install.sh | bash
source ~/.bashrc
nvm install 22
node -v
```
