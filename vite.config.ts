import { cpSync } from 'node:fs'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// https://vite.dev/config/
export default defineConfig(async ({ mode }) => {
  // Use the bundled runtime from the pinned dependency instead of uploading it twice.
  cpSync('node_modules/@mediapipe/tasks-vision/wasm', 'public/pose/wasm', { recursive: true, force: false })
  const plugins = [react(), tailwindcss()];
  try {
    // @ts-expect-error The optional source-tagging plugin has no type declarations.
    const m = await import('./.vite-source-tags.js');
    plugins.push(m.sourceTags());
  } catch { /* Source tags are optional outside the preview environment. */ }

  const env = loadEnv(mode, process.cwd(), ['VITE_', 'NEXT_PUBLIC_']);
  const processEnvDefines: Record<string, string> = {};
  for (const [key, value] of Object.entries(env)) {
    processEnvDefines[`process.env.${key}`] = JSON.stringify(value);
  }

  return {
    plugins,
    envPrefix: ['VITE_', 'NEXT_PUBLIC_'],
    define: processEnvDefines,
    // Preview hosts (e.g. the sandbox proxy) are not localhost, so allow them explicitly.
    server: { host: true, allowedHosts: ['.e2b.app', '.arcada.app', 'localhost', '127.0.0.1'] },
    preview: { host: true, allowedHosts: ['.e2b.app', '.arcada.app', 'localhost', '127.0.0.1'] },
  };
})
