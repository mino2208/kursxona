import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// base: './' — tayyor build istalgan papkadan (GitHub Pages, Netlify, oddiy hosting) ishlaydi.
// Marshrutlash HashRouter orqali, shuning uchun serverda qo'shimcha sozlash kerak emas.
export default defineConfig({
  plugins: [react()],
  base: './',
  // npm run dev:server — API so'rovlari ishlab turgan Kursxona serveriga (8080) yo'naltiriladi
  server: { port: 5173, open: false, proxy: { '/api': { target: 'http://localhost:8080' } } },
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 700,
  },
})
