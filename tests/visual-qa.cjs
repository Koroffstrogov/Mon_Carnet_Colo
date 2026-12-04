'use strict';

// Moteur de capture local. Aucune ouverture du profil utilisateur, aucun serveur.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { fixture, initializeBrowser, seedBrowser } = require('./visual-qa/fixtures.cjs');
const { measureBrowser } = require('./visual-qa/measure.cjs');
const { dependency, hash, comparePixels, writeReport } = require('./visual-qa/report.cjs');
const root = path.resolve(__dirname, '..');
const app = path.join(root, 'Mon-carnet-colo.html');
const viewports = {
  desktop: { width: 1440, height: 1000 },
  laptop: { width: 1024, height: 768 },
  mobile: { width: 390, height: 844 },
  narrow: { width: 320, height: 740 }
};

function options(args) {
  const result = { viewports: ['desktop', 'laptop'], out: path.join(root, 'tmp', 'qa-visuelle'), strict: false };
  for (let i = 0; i < args.length; i++) {
    const key = args[i];
    if (key === '--help') result.help = true;
    else if (key === '--strict') result.strict = true;
    else if (['--viewport', '--out', '--compare', '--report'].includes(key)) {
      const value = args[++i]; if (!value || value.startsWith('--')) throw new Error('Valeur manquante pour ' + key);
      if (key === '--viewport') result.viewports = value === 'all' ? Object.keys(viewports) : value.split(',');
      else result[key.slice(2)] = path.resolve(value);
    } else throw new Error('Option inconnue : ' + key);
  }
  for (const name of result.viewports) if (!viewports[name]) throw new Error('Taille inconnue : ' + name);
  if (new Set(result.viewports).size !== result.viewports.length) throw new Error('Taille répétée.');
  return result;
}

async function settle(page) {
  await page.locator('#toast').waitFor({ state: 'hidden' });
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].map(i => i.decode().catch(() => {})));
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  await page.locator('#workspace > :first-child').waitFor({ state: 'visible' });
  const brokenImages = await page.locator('img').evaluateAll(images => images.filter(i => i.getClientRects().length && i.naturalWidth === 0).map(i => i.alt || 'image sans libellé'));
  assert.deepEqual(brokenImages, [], 'Des images de l’interface ne sont pas chargées');
  assert.equal(await page.locator('#error').isVisible(), false, 'L’application affiche une erreur');
}

async function navigate(page, tab) {
  const nav = page.locator('#nav [data-tab="' + tab + '"]');
  assert.equal(await nav.count(), 1, 'Navigation identifiée sans ambiguïté : ' + tab);
  await nav.click();
  await page.locator('#nav [aria-current="page"][data-tab="' + tab + '"]').waitFor();
  if (tab === 'stay') {
    await page.waitForFunction(() => matchMedia('(max-width:700px)').matches || document.querySelectorAll('svg [data-board-link]').length === db.dossiers.length);
  }
  await settle(page);
}

async function click(page, selector) {
  const target = page.locator(selector);
  assert.equal(await target.count(), 1, 'Action identifiée sans ambiguïté : ' + selector);
  await target.click(); await settle(page);
}

async function isolatedContext(browser, name, viewport, errors) {
  const context = await browser.newContext({ viewport, offline: true, serviceWorkers: 'block', acceptDownloads: false,
    locale: 'fr-FR', timezoneId: 'Europe/Paris', colorScheme: 'light', reducedMotion: 'reduce', deviceScaleFactor: 1 });
  await context.route(/^https?:\/\//, async route => {
    errors.push(name + ' : tentative réseau bloquée ' + route.request().url().split('?')[0]); await route.abort();
  });
  await context.addInitScript(initializeBrowser, fixture);
  context.on('page', p => {
    p.on('pageerror', e => errors.push(name + ' : ' + e.message));
    p.on('console', message => { if (message.type() === 'error') errors.push(name + ' : console ' + message.text().slice(0, 300)); });
    p.on('dialog', async d => { errors.push(name + ' : dialogue inattendu ' + d.type()); await d.dismiss(); });
  });
  return context;
}

const scenarios = [
  { id: '01-fiche', title: 'Fiche enfant', tab: 'child' },
  { id: '02-sante', title: 'Santé', tab: 'health' },
  { id: '03-vaccination', title: 'Association du PDF de vaccination', tab: 'health', focus: '#vaccination-panel' },
  { id: '04-associations', title: 'Enfants & séjours', tab: 'stay' },
  { id: '05-edition-sejour', title: 'Modifier un séjour partagé', tab: 'stay', prepare: async page => {
    await click(page, '#stay-editor > summary');
  } },
  { id: '06-acces', title: 'Documents & photos', tab: 'access' },
  { id: '07-coller-mail', title: 'Coller le mail · saisie', tab: 'access', prepare: async page => {
    await click(page, '[data-action="access-paste-mail"]');
    await page.locator('#access-mail-text').fill(fixture.mail);
  } },
  { id: '08-associer-mail', title: 'Coller le mail · vérifier les carnets', continue: true, prepare: async page => {
    await click(page, '[data-action="access-analyze-mail"]');
    await page.locator('#access-mail-results').waitFor({ state: 'visible' });
    assert.equal(await page.locator('[data-mail-entry]').count(), 2);
    assert.equal(await page.locator('[data-mail-target="0"]').inputValue(), 'qa-camille-qa-mer');
  } },
  { id: '09-autorisations', title: 'Autorisations', tab: 'auth' },
  { id: '10-trousseau', title: 'Trousseau', tab: 'pack' },
  { id: '11-signatures', title: 'Signatures · première création', tab: 'signature' },
  { id: '11b-signature-enregistree', title: 'Signatures · bibliothèque et utilisation dans le carnet', continue: true, prepare: async page => {
    await page.locator('#signature-name').fill('Signature fictive');
    await page.evaluate(() => {
      // Dessin autonome reproductible : aucune image ni signature personnelle.
      const canvas = document.querySelector('#signature-canvas'), context = canvas.getContext('2d');
      context.strokeStyle = '#241c2b'; context.lineWidth = 6; context.lineCap = 'round';
      context.beginPath(); context.moveTo(130, 255); context.bezierCurveTo(220, 30, 270, 100, 210, 215);
      context.bezierCurveTo(170, 300, 380, 125, 410, 220); context.bezierCurveTo(440, 310, 470, 80, 500, 220);
      context.bezierCurveTo(525, 305, 610, 145, 650, 215); context.bezierCurveTo(710, 285, 790, 150, 850, 190);
      context.stroke(); canvasHasInk = true;
    });
    await click(page, '[data-action="save-signature"]');
    const saved = await page.evaluate(() => db.signatures.find(s => s.name === 'Signature fictive')?.id);
    assert(saved, 'La signature fictive est enregistrée');
    await page.locator('#signature-primary').selectOption(saved);
    await click(page, '[data-apply-signature="primary"]');
    await page.locator('.sig-slot .sig-preview').waitFor({ state: 'visible' });
  } },
  { id: '12-pages-pdf', title: 'Pages & PDF · couverture', tab: 'pages' },
  { id: '13-apercu-sante', title: 'Pages & PDF · fiche sanitaire', tab: 'pages', prepare: async page => {
    await click(page, '[data-preview="10"]');
  } },
  { id: '14-fiche-vierge', title: 'Première utilisation · fiche vide', prepare: async page => {
    // Réinitialisation de la base fictive dans le contexte éphémère, pas celle de l’utilisateur.
    await page.evaluate(() => { clearTimeout(saveTimer); db = newDatabase(); stayDraft = null; save(true); setTab('child'); });
  } }
];

async function main(args = process.argv.slice(2)) {
  const config = options(args);
  if (config.help) {
    console.log('node tests/visual-qa.cjs [--viewport desktop,laptop,mobile,narrow|all] [--out dossier] [--compare ancien-rapport] [--strict]\nnode tests/visual-qa.cjs --report dossier-du-rapport\nTailles par défaut : desktop,laptop. all ajoute les deux tailles de téléphone.\nSortie : index.html, manifest.json, review.json et PNG. Aucun serveur, aucune donnée personnelle.');
    return;
  }
  if (config.report) {
    const manifest = JSON.parse(await fs.readFile(path.join(config.report, 'manifest.json'), 'utf8'));
    const review = JSON.parse(await fs.readFile(path.join(config.report, 'review.json'), 'utf8'));
    for (const capture of manifest.captures) {
      assert.equal(path.basename(capture.file), capture.file);
      assert.equal(path.basename(capture.viewportFile), capture.viewportFile);
      assert.equal(hash(await fs.readFile(path.join(config.report, capture.file))), capture.sha256, 'Capture modifiée depuis la revue');
      assert.equal(hash(await fs.readFile(path.join(config.report, capture.viewportFile))), capture.viewportSha256, 'Capture du premier écran modifiée depuis la revue');
    }
    await writeReport(config.report, manifest, review); console.log(path.join(config.report, 'index.html')); return;
  }
  const { chromium } = dependency('playwright', process.env.PLAYWRIGHT_MODULE_PATH);
  let baseline, PNG;
  if (config.compare) {
    baseline = JSON.parse(await fs.readFile(path.join(config.compare, 'manifest.json'), 'utf8'));
    ({ PNG } = dependency('pngjs', process.env.QA_PNGJS_MODULE_PATH));
  }
  const sourceBytes = await fs.readFile(app);
  const directory = path.join(config.out, 'run-' + new Date().toISOString().replace(/[:.]/g, '-') + '-' + process.pid);
  await fs.mkdir(directory, { recursive: true });
  const manifest = { version: 1, createdAt: new Date().toISOString(), source: { file: 'Mon-carnet-colo.html', sha256: hash(sourceBytes) },
    fixture: hash(JSON.stringify(fixture) + initializeBrowser.toString() + seedBrowser.toString()), isolation: { protocol: 'file:', temporaryContext: true, offline: true, realClipboard: false, personalFiles: false },
    captures: [], errors: [], warnings: [] };
  const launch = { headless: true };
  if (process.env.PLAYWRIGHT_EXECUTABLE_PATH) launch.executablePath = process.env.PLAYWRIGHT_EXECUTABLE_PATH;
  else launch.channel = process.env.PLAYWRIGHT_BROWSER_CHANNEL || 'chrome';
  let browser;
  try {
    browser = await chromium.launch(launch); manifest.browser = browser.version();
    for (const name of config.viewports) {
      const context = await isolatedContext(browser, name, viewports[name], manifest.errors);
      try {
        const page = await context.newPage(); page.setDefaultTimeout(15000);
        await page.goto(pathToFileURL(app).href);
        assert.equal(new URL(page.url()).protocol, 'file:');
        const seeded = await page.evaluate(seedBrowser, fixture);
        assert.deepEqual(seeded, { children: fixture.children.map(c => c.id), carnets: 4, annexes: 3 });
        for (const [index, scenario] of scenarios.entries()) {
          if (!scenario.continue && await page.locator('#access-mail-dialog').isVisible()) await click(page, '[data-action="access-cancel-mail"]');
          if (scenario.tab) await navigate(page, scenario.tab);
          if (scenario.prepare) await scenario.prepare(page);
          await settle(page);
          await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
          if (scenario.focus) await page.locator(scenario.focus).scrollIntoViewIfNeeded();
          await settle(page);
          const id = name + '-' + scenario.id, file = id + '.png', viewportFile = id + '-viewport.png';
          const viewportBytes = await page.screenshot({ path: path.join(directory, viewportFile), animations: 'disabled', caret: 'hide' });
          const bytes = await page.screenshot({ path: path.join(directory, file), fullPage: true, animations: 'disabled', caret: 'hide' });
          assert.equal(viewportBytes.readUInt32BE(16), viewports[name].width);
          assert.equal(viewportBytes.readUInt32BE(20), viewports[name].height);
          const metrics = await page.evaluate(measureBrowser);
          const capture = { id, step: index + 1, title: scenario.title, viewport: name, ...viewports[name], file, viewportFile,
            sha256: hash(bytes), viewportSha256: hash(viewportBytes), scenario: hash(scenario.id + scenario.title + scenario.tab + scenario.focus + String(scenario.prepare)), metrics };
          if (baseline) {
            const previous = baseline.captures.find(c => c.id === id);
            if (!previous || baseline.fixture !== manifest.fixture || previous.scenario !== capture.scenario || previous.width !== capture.width || previous.height !== capture.height) capture.comparison = { status: 'incompatible' };
            else {
              assert.equal(path.basename(previous.file), previous.file);
              const oldBytes = await fs.readFile(path.join(config.compare, previous.file));
              assert.equal(hash(oldBytes), previous.sha256, 'Référence PNG modifiée');
              const result = comparePixels(oldBytes, bytes, PNG);
              if (result.diff && result.changed) { result.file = id + '-diff.png'; await fs.writeFile(path.join(directory, result.file), result.diff); }
              delete result.diff; capture.comparison = result;
            }
          }
          manifest.captures.push(capture);
          if (metrics.horizontalOverflow || metrics.overflow.length || metrics.clippedLabels.length || metrics.fixedClipping.length) manifest.warnings.push(id + ' : mise en page à examiner');
          console.log('CAPTURE ' + id);
        }
      } finally { await context.close(); }
    }
    assert.equal(hash(await fs.readFile(app)), manifest.source.sha256, 'Le fichier applicatif a changé pendant la capture');
  } catch (e) {
    manifest.errors.push(e.message); console.error(e.stack || e.message);
  } finally {
    if (browser) await browser.close();
    const review = { summary: '', captures: Object.fromEntries(manifest.captures.map(c => [c.id, { sha256: '', health: 'À examiner', notes: [] }])) };
    await fs.writeFile(path.join(directory, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
    await fs.writeFile(path.join(directory, 'review.json'), JSON.stringify(review, null, 2) + '\n');
    await writeReport(directory, manifest, review);
    console.log('RAPPORT ' + path.join(directory, 'index.html'));
    console.log(`${manifest.captures.length} captures, ${manifest.errors.length} erreurs, ${manifest.warnings.length} alertes de mise en page.`);
  }
  const changed = manifest.captures.some(c => c.comparison && (['dimensions', 'incompatible'].includes(c.comparison.status) || c.comparison.ratio > .005));
  if (manifest.errors.length || (config.strict && (manifest.warnings.length || changed))) process.exitCode = 1;
  return { directory, manifest };
}

module.exports = { options, main, scenarios, viewports, isolatedContext };
if (require.main === module) main().catch(e => { console.error(e.message); process.exitCode = 1; });
