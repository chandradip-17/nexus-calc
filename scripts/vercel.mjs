// Packages the finished build for Vercel in its Build Output format: https://vercel.com/docs/build-output-api
// The server is bundled here because Vercel's own bundler crashes on a big-integer routine in a maths library.
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { build } from 'vite'
import { SECURITY } from '../server/app.ts'

const root = path.resolve(import.meta.dirname, '..')
const out = path.join(root, '.vercel', 'output')
const fn = path.join(out, 'functions', 'api.func')
if (!existsSync(path.join(root, 'dist', 'index.html'))) { console.error('There is no build yet. Run "npm run build" first.'); process.exit(1) }

rmSync(out, { recursive: true, force: true })
mkdirSync(fn, { recursive: true })
cpSync(path.join(root, 'dist'), path.join(out, 'static'), { recursive: true })

await build({
  configFile: false, root, publicDir: false, logLevel: 'warn',
  ssr: { noExternal: true },
  build: { ssr: 'server/vercel.ts', outDir: fn, emptyOutDir: true, target: 'node24', minify: false, rollupOptions: { output: { entryFileNames: 'index.mjs', codeSplitting: false } } },
})
const json = (file, value) => writeFileSync(file, JSON.stringify(value, null, 2))
json(path.join(fn, '.vc-config.json'), { runtime: 'nodejs24.x', handler: 'index.mjs', launcherType: 'Nodejs', shouldAddHelpers: false, supportsResponseStreaming: true })
json(path.join(out, 'config.json'), {
  version: 3,
  routes: [
    { src: '^/(?!api(?:/|$)).*$', headers: SECURITY, continue: true },
    { handle: 'filesystem' },
    { src: '^/api(?:/.*)?$', dest: '/api' },
    // Page addresses have no dot. Anything else that is missing is a real 404.
    { src: '^/[^.]*$', dest: '/index.html' },
  ],
})
console.log('Packaged for Vercel in .vercel/output')
