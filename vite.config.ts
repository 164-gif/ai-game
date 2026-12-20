import { defineConfig } from 'vite'

export default defineConfig({
  // GitHub Pages hosts this project under /ai-game/, while local preview uses /.
  base: process.env.GITHUB_ACTIONS ? '/ai-game/' : '/',
})
