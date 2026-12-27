// Prepare only the fixed demos in a fresh directory. Never collect local reports.
import { execFileSync } from 'node:child_process'
import { copyFile, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright'

const home = 'https://cysita.github.io/hoverpaths/'
const output = resolve('hoverpaths-report')
await mkdir(output, { recursive: true })
const run = await mkdtemp(join(output, 'recording-'))
execFileSync(process.execPath, ['cli.mjs', '--demo', '--out', run], { stdio: 'inherit' })
execFileSync(process.execPath, ['cli.mjs', '--demo-errors', '--out', join(run, 'errors')], { stdio: 'inherit' })
const site = join(run, 'pages')
await mkdir(site)
await writeFile(join(site, '.nojekyll'), '')
await copyFile('LICENSE', join(site, 'LICENSE'))

for (const [file, title, description] of [
  ['index.html', 'Hoverpaths · Replay submenu failures with Playwright',
    'Inspect 12 recorded mouse paths. See why a diagonal move closes a submenu, compare switch delays and download a Playwright regression test.'],
  ['errors.html', 'Hoverpaths · Target reached with errors',
    'All four paths reach the same brush. Jump to a page exception during the crossing and a console error during cleanup. Replay the fix with Playwright.'],
  ['playground.html', 'Hoverpaths · Try three submenu behaviors by hand',
    'Move from Dawn to Hibiscus. Compare instant switching, a fixed delay and directional grace, then replay the matching Chromium recording.']
]) {
  const errors = file === 'errors.html'
  const html = await readFile(errors ? join(run, 'errors', 'index.html') : join(run, file), 'utf8')
  const mark = html.match(/class="brand"><svg(.*?)<\/svg>/s)[1]
  const icon = '<svg xmlns="http://www.w3.org/2000/svg" color="#5541d9"' + mark + '</svg>'
  const url = file === 'index.html' ? home : home + file
  const alt = errors ? 'The mouse reached Chisel. Two error markers appear on the timeline below the brush menu.'
    : 'A recorded diagonal path from Dawn to Hibiscus. A red cross marks where the adjacent row took over.'
  const image = home + (errors ? 'errors.png' : 'preview.png')
  const head = `<title>${title}</title>
<link rel="icon" type="image/svg+xml" href="data:image/svg+xml;base64,${Buffer.from(icon).toString('base64')}">
<link rel="canonical" href="${url}">
<meta name="description" content="${description}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Hoverpaths">
<meta property="og:url" content="${url}">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${description}">
<meta property="og:image" content="${image}">
<meta property="og:image:width" content="1200">
${errors ? '' : '<meta property="og:image:height" content="630">'}
<meta property="og:image:alt" content="${alt}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${title}">
<meta name="twitter:description" content="${description}">
<meta name="twitter:image" content="${image}">
<meta name="twitter:image:alt" content="${alt}">`
  const styled = html.replace('<html lang="en">', '<html lang="en" data-site>')
  await writeFile(join(site, file), styled.replace(/<title>.*?<\/title>/, () => head))
}

const browser = await chromium.launch()
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 924 } })
  await page.goto(pathToFileURL(join(site, 'errors.html')).href + '#stale-diagonal')
  await page.locator('#events button').first().click({ timeout: 3000 })
  await page.screenshot({ path: 'docs/errors.png', fullPage: true })
  await copyFile('docs/errors.png', join(site, 'errors.png'))
  const report = pathToFileURL(join(site, 'index.html')).href
  await page.goto(report + '#delay-switch')
  await page.waitForSelector('#practice[href$="#delay-switch"]', { timeout: 3000 })
  await page.goto(report + '#instant-diagonal')
  await page.waitForSelector('#practice[href$="#instant-diagonal"]', { timeout: 3000 })
  await page.waitForSelector('#plot image', { timeout: 3000 })
  await page.screenshot({ path: 'docs/report.png', fullPage: true })
  // Compose the social image from the live logo and recorded SVG, including
  // the actual cropped Chromium screenshot and failure point.
  const plot = await page.locator('#plot').evaluate(el => el.outerHTML)
  const mark = await page.locator('.brand svg').evaluate(el => el.outerHTML)
  await page.setViewportSize({ width: 1200, height: 630 })
  await page.setContent(`<!doctype html>
    <style>
      body{margin:0;display:flex;align-items:center;height:630px;background:#f6f7fa;color:#192338;
        font:26px/1.42 "Segoe UI",Arial,sans-serif}
      main{width:446px;padding-left:58px}
      header{display:flex;align-items:center;gap:12px;font-size:34px;font-weight:720;letter-spacing:-1.4px}
      header svg{width:42px;height:42px;color:#5541d9}
      h1{font-size:66px;line-height:1.02;letter-spacing:-3.8px;margin:58px 0 28px}
      p{color:#49566e;margin:0;max-width:390px}
      aside{width:650px;background:radial-gradient(#c6cbdf 1px,transparent 1px) 0 0/16px 16px,#eef0f7;
        padding:60px 0;border-radius:24px;border:1px solid #dde2ed}
      #plot{width:100%;display:block}
    </style>
    <main><header>${mark}Hoverpaths</header><h1>Where did the submenu go?</h1>
    <p>Replay the mouse path.<br>Test the fix with Playwright.</p></main>
    <aside>${plot}</aside>`)
  await page.screenshot({ path: 'docs/preview.png' })
  await copyFile('docs/preview.png', join(site, 'preview.png'))
} finally {
  await browser.close()
}
console.log('Static Pages files only: ' + site)
