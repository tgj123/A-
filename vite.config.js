import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { marketOverviewSnapshots } from './server/marketOverviewSnapshots.mjs';
export default defineConfig({
    plugins: [react(), marketOverviewSnapshots()],
    server: {
        host: '0.0.0.0',
        proxy: {
            '/fund-flow-api': {
                target: 'http://127.0.0.1:8787',
                changeOrigin: true,
                rewrite: (path) => path.replace(/^\/fund-flow-api/, ''),
            },
            '/market-flow-api': {
                target: 'https://push2.eastmoney.com',
                changeOrigin: true,
                rewrite: (path) => path.replace(/^\/market-flow-api/, ''),
            },
            '/tencent-api': {
                target: 'https://proxy.finance.qq.com',
                changeOrigin: true,
                rewrite: (path) => path.replace(/^\/tencent-api/, ''),
                headers: { Referer: 'https://stockapp.finance.qq.com/' },
            },
        },
    },
});
