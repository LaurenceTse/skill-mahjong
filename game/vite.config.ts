import { defineConfig } from 'vite';
import legacy from '@vitejs/plugin-legacy';
// 电视 / 老盒子的系统 WebView 往往停在很老的 Chrome 内核：额外出一份兼容包 + 按需补丁
export default defineConfig({
  base: './',
  plugins: [legacy({ targets: ['chrome >= 49', 'android >= 5'], modernPolyfills: true })],
  build: { cssTarget: 'chrome61', outDir: 'dist' },
});
