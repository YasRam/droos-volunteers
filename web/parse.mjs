import { chromium } from '@playwright/test'
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome' })
const p = await b.newPage()
await p.setContent('<input type=file id=f>')
await p.addScriptTag({ path: 'node_modules/read-excel-file/bundle/read-excel-file.min.js' })
await p.setInputFiles('#f', process.argv[2])
const r = await p.evaluate(async () => {
  const t = Date.now()
  const f = document.getElementById('f').files[0]
  const out = {}
  for (const [name, arg] of [['file', f], ['buf', await f.arrayBuffer()], ['blob', new Blob([await f.arrayBuffer()])]]) {
    try { const s = await readXlsxFile(arg); out[name] = { ok: true, n: Array.isArray(s) ? s.length : typeof s, first: JSON.stringify(s[0]).slice(0, 300) } }
    catch (e) { out[name] = String(e) }
  }
  return { ms: Date.now() - t, out, type: typeof readXlsxFile }
})
console.log(JSON.stringify(r).slice(0, 2000))
await b.close()
