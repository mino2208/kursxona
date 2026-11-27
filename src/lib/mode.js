// Ilova qaysi rejimda ishlaydi:
//   • server — sahifani Kursxona serveri bergan (index.html'da <meta name="kursxona-server">)
//              yoki ishlab chiqishda VITE_SERVER=1 (npm run dev:server)
//   • lokal  — ma'lumotlar shu brauzerda (IndexedDB), server yo'q
const env = typeof import.meta !== 'undefined' ? import.meta.env : undefined

export const SERVER_MODE =
  (typeof document !== 'undefined' && !!document.querySelector('meta[name="kursxona-server"]')) || env?.VITE_SERVER === '1'
