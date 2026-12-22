// Renders the PNG app icons from public/icon.svg. Only needed when the logo changes.
import { chromium } from '@playwright/test'
import { readFileSync } from 'node:fs'
const svg = readFileSync('public/icon.svg', 'utf8').replace('rx="15"', 'rx="0"')
const b = await chromium.launch({ channel: 'msedge' })
for (const s of [192, 512]) { const p = await b.newPage({ viewport: { width: s, height: s } }); await p.setContent(`<style>*{margin:0}svg{display:block;width:${s}px;height:${s}px}</style>${svg}`); await p.screenshot({ path: `public/icon-${s}.png` }) }
await b.close()
