'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { options, scenarios, isolatedContext } = require('./visual-qa.cjs');
const { fixture, seedBrowser } = require('./visual-qa/fixtures.cjs');
const { measureBrowser } = require('./visual-qa/measure.cjs');
const { dependency, hash, comparePixels, reportHTML } = require('./visual-qa/report.cjs');
const { PNG } = dependency('pngjs', process.env.QA_PNGJS_MODULE_PATH);
let passed = 0;
function test(name, run) { run(); passed++; console.log('OK ' + name); }
function png(width, height, color) {
  const image = new PNG({ width, height });
  for (let i = 0; i < image.data.length; i += 4) image.data.set(color, i);
  return PNG.sync.write(image);
}
test('options explicites et erreurs de configuration avant de lancer le navigateur', () => {
  assert.deepEqual(options([]).viewports, ['desktop', 'laptop']);
  assert.deepEqual(options(['--viewport', 'desktop,mobile']).viewports, ['desktop', 'mobile']);
  assert.equal(options(['--viewport', 'all']).viewports.length, 4);
  for (const args of [['--viewport'], ['--viewport', 'x'], ['--viewport', 'mobile,mobile'], ['--inconnu']]) assert.throws(() => options(args));
});
test('parcours nommés et jeu fictif autonome', () => {
  assert.equal(new Set(scenarios.map(s => s.id)).size, scenarios.length);
  assert.equal(fixture.children.length, 3); assert.equal(fixture.pairs.length, 4);
  assert(fixture.children.every(c => c.id.startsWith('qa-')));
  assert.match(fixture.mail, /FICTIF/);
});
test('comparaison pixel identique', () => {
  const image = png(2, 2, [255, 255, 255, 255]);
  const result = comparePixels(image, image, PNG); assert.equal(result.changed, 0); assert.equal(result.status, 'same');
});
test('tolérance aux faibles écarts de couleur', () => {
  assert.equal(comparePixels(png(2, 2, [250, 250, 250, 255]), png(2, 2, [255, 255, 255, 255]), PNG).changed, 0);
});
test('détection et image des pixels modifiés', () => {
  const result = comparePixels(png(2, 2, [255, 255, 255, 255]), png(2, 2, [0, 0, 0, 255]), PNG);
  assert.equal(result.changed, 4); assert.equal(result.ratio, 1);
  assert.equal(PNG.sync.read(result.diff).width, 2);
});
test('dimensions incompatibles signalées', () => {
  assert.equal(comparePixels(png(2, 2, [0, 0, 0, 255]), png(3, 2, [0, 0, 0, 255]), PNG).status, 'dimensions');
});
test('rapport échappé et revue liée à la capture exacte', () => {
  const manifest = { createdAt: '2026-10-22', browser: 'test', source: { sha256: 'source' }, errors: [], captures: [{ id: 'x', step: 1,
    title: '<script>danger</script>', viewport: 'test', width: 2, height: 2, file: 'x.png', viewportFile: 'x-viewport.png', sha256: 'abc',
    metrics: { horizontalOverflow: false, overflow: [], clippedLabels: [], smallText: [], contrast: [], smallTargets: [], document: { height: 2 } } }] };
  const pending = reportHTML(manifest, { captures: { x: { sha256: 'autre', health: 'VALIDÉ' } } });
  assert(!pending.includes('VALIDÉ')); assert(!pending.includes('<script>')); assert(pending.includes('&lt;script&gt;'));
  const accepted = reportHTML(manifest, { captures: { x: { sha256: 'abc', health: 'À simplifier', notes: ['<b>note</b>'] } } });
  assert(accepted.includes('capture examinée')); assert(accepted.includes('&lt;b&gt;note&lt;/b&gt;'));
  assert.equal(hash('capture'), hash(Buffer.from('capture')));
});
async function browserChecks() {
  const { chromium } = dependency('playwright', process.env.PLAYWRIGHT_MODULE_PATH);
  const launch = { headless: true };
  if (process.env.PLAYWRIGHT_EXECUTABLE_PATH) launch.executablePath = process.env.PLAYWRIGHT_EXECUTABLE_PATH;
  else launch.channel = process.env.PLAYWRIGHT_BROWSER_CHANNEL || 'chrome';
  const app = path.resolve(__dirname, '..', 'Mon-carnet-colo.html'), original = hash(await fs.readFile(app));
  const browser = await chromium.launch(launch), errors = [];
  try {
    const a = await isolatedContext(browser, 'isolation-a', { width: 1024, height: 768 }, errors);
    const first = await a.newPage(); await first.goto(pathToFileURL(app).href);
    await first.evaluate(seedBrowser, fixture);
    await first.evaluate(() => localStorage.setItem('qa-marker', 'fictif'));
    const b = await isolatedContext(browser, 'isolation-b', { width: 1024, height: 768 }, errors);
    const second = await b.newPage(); await second.goto(pathToFileURL(app).href);
    assert.deepEqual(await second.evaluate(() => ({ marker: localStorage.getItem('qa-marker'), children: db.children.length, first: db.children[0].person })), { marker: null, children: 1, first: {} });
    passed++; console.log('OK stockage et données séparés entre deux contextes');
    await first.locator('.sidebar').evaluate(menu => { menu.scrollTop = menu.scrollHeight; });
    const help = await first.locator('.sidebar [data-action="help"]').boundingBox();
    assert(help && help.y >= 0 && help.y + help.height <= 768);
    passed++; console.log('OK commandes du menu accessibles après défilement à 768 px de haut');
    const nativeAccess = await first.evaluate(async () => {
      const result = [];
      for (const action of [() => navigator.clipboard.readText(), () => window.showDirectoryPicker()]) {
        try { await action(); result.push('unexpected'); } catch (e) { result.push(e.name); }
      }
      return result;
    });
    assert.deepEqual(nativeAccess, ['NotAllowedError', 'AbortError']);
    assert.equal(hash(await fs.readFile(app)), original);
    assert.deepEqual(errors, []);
    passed++; console.log('OK presse-papiers et dossiers réels inaccessibles ; source inchangée');
    await assert.rejects(second.goto('https://qa.example.invalid/offline-check'));
    assert(errors.some(e => e.includes('tentative réseau bloquée https://qa.example.invalid/offline-check')));
    passed++; console.log('OK tentative réseau bloquée par le moteur');
    const layout = await b.newPage(); await layout.goto(pathToFileURL(app).href);
    await layout.evaluate(() => { document.body.innerHTML = '<aside id="qa-menu" style="position:fixed;top:0;height:100px"><button style="margin-top:900px">Commande de test</button></aside>'; });
    assert.equal((await layout.evaluate(measureBrowser)).fixedClipping.length, 1);
    await layout.evaluate(() => { document.querySelector('#qa-menu').style.overflowY = 'auto'; });
    assert.equal((await layout.evaluate(measureBrowser)).fixedClipping.length, 0);
    passed++; console.log('OK commandes fixes hors hauteur détectées, menu défilant accepté');
    await a.close(); await b.close();
  } finally { await browser.close(); }
}
(async () => {
  if (process.argv.includes('--browser')) await browserChecks();
  console.log(passed + ' groupes de vérifications du moteur réussis.');
})().catch(e => { console.error(e.stack || e.message); process.exitCode = 1; });
