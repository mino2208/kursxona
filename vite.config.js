import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// base: './' — tayyor build istalgan papkadan (GitHub Pages, Netlify, oddiy hosting) ishlaydi.
// Marshrutlash HashRouter orqali, shuning uchun serverda qo'shimcha sozlash kerak emas.
export default defineConfig({
  plugins: [react()],
  base: './',
  server: { port: 5173, open: false },
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 700,
  },
})
