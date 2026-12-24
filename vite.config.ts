import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'node:path';
import { existsSync, readFileSync, statSync } from 'node:fs';

const ROOT_STATIC_DIRS = ['/data', '/brand', '/icons', '/assets/offline-tts', '/js/vendor'];
const ROOT_STATIC_FILES = new Set(['/manifest.webmanifest', '/sw.js', '/about.html', '/demo-labels.html', '/whatsapp.html']);
const MIME: Record<string, string> = {
  '.json': 'application/json; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.mp3': 'audio/mpeg',
  '.js': 'text/javascript; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8'
};

function serveRootAssetsPlugin() {
  return {
    name: 'spray-sathi-root-assets',
    configureServer(server: { middlewares: { use: (fn: (req: any, res: any, next: any) => void) => void } }) {
      server.middlewares.use((req, res, next) => {
        const cleanUrl = String(req.url || '/').split('?')[0];
        const matchDir = ROOT_STATIC_DIRS.some((d) => cleanUrl.startsWith(`${d}/`));
        const matchFile = ROOT_STATIC_FILES.has(cleanUrl);
        if (!matchDir && !matchFile) return next();
        const abs = path.resolve(process.cwd(), `.${cleanUrl}`);
        if (!abs.startsWith(process.cwd()) || !existsSync(abs) || !statSync(abs).isFile()) return next();
        const ext = path.extname(abs).toLowerCase();
        res.setHeader('Content-Type', MIME[ext] || 'application/octet-stream');
        res.end(readFileSync(abs));
      });
    }
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), serveRootAssetsPlugin()],
  resolve: {
    alias: {
      '@': path.resolve(process.cwd(), 'src'),
      '@lib': path.resolve(process.cwd(), 'lib')
    }
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:4173',
        changeOrigin: true
      }
    }
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks(id: string) {
          if (id.includes('node_modules/recharts')) return 'charts';
          if (id.includes('node_modules/react') || id.includes('node_modules/framer-motion') || id.includes('node_modules/lucide-react')) return 'vendor';
        }
      }
    }
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}']
  }
});
