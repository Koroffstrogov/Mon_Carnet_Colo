'use strict';

// Données et PDF entièrement fictifs, navigateur éphémère et aucun accès réseau.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const vm = require('node:vm');
const { pathToFileURL } = require('node:url');
const { createHash } = require('node:crypto');
let chromium;
try { ({ chromium } = require(process.env.PLAYWRIGHT_MODULE_PATH || 'playwright')); }
catch { console.error('Playwright est requis : définir PLAYWRIGHT_MODULE_PATH ou installer le module séparément.'); process.exitCode = 1; return; }
const root = path.resolve(__dirname, '..'), output = path.join(root, 'tmp', 'pdfs');
const sourceDirectory = path.join(output, 'vaccinations-fictives');
const url = pathToFileURL(path.join(root, 'Mon-carnet-colo.html')).href;
const action = (page, name) => page.locator('[data-action="' + name + '"]');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
let PDFLib, documents, applicationHTML;

async function prepare() {
  const html = await fs.readFile(path.join(root, 'Mon-carnet-colo.html'), 'utf8');
  applicationHTML = html;
  const source = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)][0][1];
  const sandbox = vm.createContext({ atob, btoa, console, Uint8Array, ArrayBuffer, setTimeout, clearTimeout });
  new vm.Script(source).runInContext(sandbox); PDFLib = sandbox.PDFLib;
  await fs.mkdir(sourceDirectory, { recursive: true });
  documents = {};
  for (const [id, first, count] of [['camille', 'CAMILLE', 2], ['noe', 'NOE', 1], ['lou', 'LOU', 3]]) {
    const pdf = await PDFLib.PDFDocument.create(), font = await pdf.embedFont(PDFLib.StandardFonts.Helvetica);
    for (let i = 0; i < count; i++) {
      const page = pdf.addPage(); page.setSize(i === 1 ? 842 : 595, i === 1 ? 595 : 842);
      page.node.set(PDFLib.PDFName.of('VaccinationTestChild'), PDFLib.PDFString.of(id));
      page.drawRectangle({ x: 28, y: page.getHeight() - 150, width: page.getWidth() - 56, height: 120, color: PDFLib.rgb(.92, .96, .98) });
      page.drawText('VACCINATION - COPIE FICTIVE', { x: 48, y: page.getHeight() - 68, size: 21, font });
      page.drawText(first + ' EXEMPLE - FEUILLE ' + (i + 1), { x: 48, y: page.getHeight() - 100, size: 17, font });
      page.drawText('Document de test, aucune donnee medicale reelle.', { x: 48, y: page.getHeight() - 188, size: 12, font });
      if (id === 'camille' && i === 1) {
        const field = pdf.getForm().createTextField('note-fictive');
        field.setText('Information fictive conservee dans la copie imprimee');
        field.addToPage(page, { x: 48, y: 290, width: 650, height: 35, font });
      }
      if (id === 'lou' && i === 2) page.setRotation(PDFLib.degrees(90));
    }
    pdf.getForm().updateFieldAppearances(font);
    const bytes = Buffer.from(await pdf.save()), name = first + '-vaccination.pdf';
    documents[id] = { name, bytes, pages: count };
    await fs.writeFile(path.join(sourceDirectory, name), bytes);
  }
  await fs.writeFile(path.join(sourceDirectory, 'Illisible.pdf'), 'PDF fictif volontairement invalide');
}

async function inspect(bytes) {
  const pdf = await PDFLib.PDFDocument.load(new Uint8Array(bytes));
  return JSON.parse(JSON.stringify({
    pages: pdf.getPageCount(), fields: pdf.getForm().getFields().length,
    annexes: pdf.getPages().map(p => p.node.get(PDFLib.PDFName.of('VaccinationTestChild'))?.decodeText()).filter(Boolean),
    sizes: pdf.getPages().map(p => ({ ...p.getSize(), rotation: p.getRotation().angle }))
  }));
}
async function seed(page) {
  await page.evaluate(async () => {
    clearTimeout(saveTimer); db = newDatabase(); stayDraft = null; saveBlocked = false;
    db.children = ['camille', 'noe', 'lou'].map((id, i) => ({
      id, person: { first: ['Camille', 'Noé', 'Lou'][i], last: 'Exemple' }, health: {}, photo: null
    }));
    db.stays = [
      { id: 'sea', centre: 'Colo mer', start: '2027-07-10', end: '2027-07-24' },
      { id: 'mountain', centre: 'Colo montagne', start: '2027-08-02', end: '2027-08-16' }
    ];
    for (const id of ['camille', 'noe', 'lou']) associate(db, id, 'sea').id = id + '-sea';
    associate(db, 'camille', 'mountain').id = 'camille-mountain';
    db.currentChildId = 'camille'; db.currentDossierId = 'camille-sea'; db.currentStayId = 'sea';
    save(true); setTab('health'); await ensureVaccinationReady();
    window.testDownloads = [];
  });
}
async function nativeFolder(page) {
  const files = Object.values(documents).map(d => ({ name: d.name, bytes: Array.from(d.bytes) }));
  files.push({ name: 'Illisible.pdf', bytes: Array.from(Buffer.from('PDF fictif volontairement invalide')) });
  await page.evaluate(async files => {
    let directory;
    if (location.protocol === 'file:') {
      // Les handles choisis sur disque sont simulés sans lire de dossier personnel.
      // OPFS refuse file:// ; le stockage d'un vrai handle est testé sur une origine locale isolée.
      const values = new Map();
      const missing = () => new DOMException('Fichier fictif absent', 'NotFoundError');
      const entry = name => ({
        name, kind: 'file',
        getFile: async () => { if (!values.has(name)) throw missing(); return values.get(name); },
        createWritable: async () => {
          let bytes;
          return {
            write: async value => { bytes = value; },
            close: async () => { values.set(name, new File([bytes], name, { type: 'application/pdf' })); }
          };
        }
      });
      directory = {
        name: 'vaccinations-fictives', kind: 'directory',
        queryPermission: async () => 'granted', requestPermission: async () => 'granted',
        getFileHandle: async (name, options = {}) => { if (!values.has(name) && !options.create) throw missing(); return entry(name); },
        removeEntry: async name => { values.delete(name); },
        values: async function* () { for (const name of values.keys()) yield entry(name); }
      };
    } else directory = await (await navigator.storage.getDirectory()).getDirectoryHandle('vaccinations-fictives', { create: true });
    for (const file of files) {
      const handle = await directory.getFileHandle(file.name, { create: true }), writer = await handle.createWritable();
      await writer.write(new Uint8Array(file.bytes)); await writer.close();
    }
    window.testVaccinationDirectory = directory; window.testPickerCalls = 0;
    window.showDirectoryPicker = async () => { window.testPickerCalls++; return directory; };
  }, files);
  await action(page, 'vaccination-folder').click();
  await page.waitForFunction(() => vaccinationStatus === 'ready' && !vaccinationBusy);
  assert.equal(await page.evaluate(() => db.vaccinationFolder), 'vaccinations-fictives');
}
async function associate(page, id) {
  if (await page.locator('#child-picker').inputValue() !== id) await page.locator('#child-picker').selectOption(id);
  await page.locator('#vaccination-file').selectOption(documents[id].name);
  await action(page, 'vaccination-associate').click();
  await page.waitForFunction(({ id, name }) => !vaccinationBusy && db.children.find(c => c.id === id)?.vaccination?.path === name, { id, name: documents[id].name });
}
async function download(page, label) {
  const pending = page.waitForEvent('download');
  await action(page, 'download-pdf').click();
  const item = await pending, destination = path.join(output, label + '.pdf');
  await item.saveAs(destination);
  return inspect(await fs.readFile(destination));
}
async function confirm(page, accept, run) {
  const pending = page.waitForEvent('dialog'), operation = run(), dialog = await pending;
  assert.equal(dialog.type(), 'confirm'); const message = dialog.message();
  if (accept) await dialog.accept(); else await dialog.dismiss();
  await operation; return message;
}
async function sourceHashes(page) {
  return page.evaluate(async () => {
    const result = {};
    for await (const file of window.testVaccinationDirectory.values()) if (file.kind === 'file') result[file.name] = await vaccinationDigest(new Uint8Array(await (await file.getFile()).arrayBuffer()));
    return result;
  });
}

async function main() {
  await prepare();
  // Les téléchargements de ces tests restent avec leurs autres sorties fictives.
  // Le répertoire temporaire système peut être inaccessible au navigateur isolé.
  const downloadsPath = path.join(output, 'telechargements-fictifs');
  await fs.mkdir(downloadsPath, { recursive: true });
  const options = { headless: true, downloadsPath };
  if (process.env.PLAYWRIGHT_EXECUTABLE_PATH) options.executablePath = process.env.PLAYWRIGHT_EXECUTABLE_PATH;
  else options.channel = process.env.PLAYWRIGHT_BROWSER_CHANNEL || 'chrome';
  const browser = await chromium.launch(options); let passed = 0;
  async function test(name, run, settings = {}) {
    const context = await browser.newContext({ offline: true, acceptDownloads: true, viewport: settings.viewport || { width: 1450, height: 1050 } });
    const errors = [], requests = [];
    const nativeURL = 'http://127.0.0.1:48769/vaccination-test.html';
    await context.route(/^https?:\/\//, route => {
      if (settings.nativeStorage && route.request().url() === nativeURL) return route.fulfill({ status: 200, contentType: 'text/html', body: applicationHTML });
      requests.push(route.request().url()); return route.abort();
    });
    const page = await context.newPage(); page.on('pageerror', error => errors.push(error.message));
    try {
      await page.goto(settings.nativeStorage ? nativeURL : url); await seed(page); await run(page, context);
      assert.deepEqual(errors, []); assert.deepEqual(requests, []);
      console.log('OK ' + name); passed++;
    } finally { await context.close(); }
  }
  try {
    await test('un dossier et trois enfants associés à trois PDF distincts, originaux inchangés', async page => {
      await nativeFolder(page); const originals = await sourceHashes(page);
      for (const id of ['camille', 'noe', 'lou']) await associate(page, id);
      assert.equal(await page.evaluate(() => window.testPickerCalls), 1);
      const saved = await page.evaluate(() => { save(true); return JSON.stringify(db); });
      for (const [id, doc] of Object.entries(documents)) {
        const ref = JSON.parse(saved).children.find(c => c.id === id).vaccination;
        assert.equal(ref.path, doc.name); assert.equal(ref.pages, doc.pages); assert.equal(ref.digest, hash(doc.bytes));
      }
      assert.ok(saved.length < 15000); assert.ok(!saved.includes('%PDF-')); assert.ok(!saved.includes('base64'));
      assert.deepEqual(await sourceHashes(page), originals);
      assert.equal(await page.evaluate(raw => JSON.stringify(validateDatabase(parseBackup(raw))), saved), saved);
      if (process.env.TEST_SCREENSHOT_DIR) {
        await page.locator('#child-picker').selectOption('camille');
        await page.locator('#vaccination-panel').scrollIntoViewIfNeeded();
        await page.screenshot({ path: path.join(process.env.TEST_SCREENSHOT_DIR, 'vaccination-health-desktop.png') });
      }
    });

    await test('téléchargement : annexe du bon enfant, pages et champs du carnet conservés', async page => {
      await nativeFolder(page);
      for (const id of ['camille', 'noe', 'lou']) await associate(page, id);
      const originals = await sourceHashes(page);
      for (const id of ['camille', 'noe', 'lou']) {
        await page.locator('#child-picker').selectOption(id); await page.locator('[data-tab="pages"]').first().click();
        assert.equal(await page.locator('#include-vaccination').isChecked(), true);
        assert.match(await page.locator('#page-count').innerText(), new RegExp('^' + (10 + documents[id].pages) + ' pages'));
        const result = await download(page, 'carnet-vaccination-' + id);
        assert.equal(result.pages, 10 + documents[id].pages); assert.equal(result.fields, 226);
        assert.deepEqual(result.annexes, Array(documents[id].pages).fill(id));
        const original = await inspect(documents[id].bytes);
        assert.deepEqual(result.sizes.slice(-documents[id].pages), original.sizes);
        await page.locator('[data-tab="health"]').first().click();
      }
      assert.deepEqual(await sourceHashes(page), originals);
    });

    await test('sélection indépendante par séjour, vaccination seule et PDF figé', async page => {
      await nativeFolder(page); await associate(page, 'camille');
      await page.locator('#dossier-picker').selectOption('camille-sea');
      await page.locator('[data-tab="pages"]').first().click();
      await page.locator('#include-vaccination').uncheck();
      const without = await download(page, 'carnet-sans-vaccination');
      assert.equal(without.pages, 10); assert.deepEqual(without.annexes, []);
      await page.locator('#dossier-picker').selectOption('camille-mountain');
      assert.equal(await page.locator('#include-vaccination').isChecked(), true);
      await action(page, 'no-pages').click();
      assert.equal(await page.locator('#include-vaccination').isChecked(), false);
      await page.locator('#include-vaccination').check(); await page.locator('#editable-pdf').uncheck();
      const only = await download(page, 'vaccination-seule');
      assert.equal(only.pages, 2); assert.equal(only.fields, 0); assert.deepEqual(only.annexes, ['camille', 'camille']);
      await page.reload(); await page.locator('[data-tab="pages"]').first().click();
      assert.equal(await page.locator('#include-vaccination').isChecked(), true);
      assert.match(await page.locator('#page-count').innerText(), /^2 pages/);
      await page.locator('#dossier-picker').selectOption('camille-sea');
      assert.equal(await page.locator('#include-vaccination').isChecked(), false);
    });

    await test('handle natif mémorisé et aperçu complet après réouverture (origine locale isolée)', async (page, context) => {
      await nativeFolder(page); await associate(page, 'camille'); await page.reload();
      await page.locator('[data-tab="health"]').first().click();
      await page.waitForFunction(() => vaccinationStatus === 'ready');
      assert.equal(await page.evaluate(() => vaccinationHandle?.name), 'vaccinations-fictives');
      await page.locator('[data-tab="pages"]').first().click();
      await page.locator('[data-preview="vaccination"]').click();
      await page.locator('.vaccination-frame').waitFor({ state: 'visible' });
      assert.match(await page.locator('.vaccination-frame').getAttribute('src'), /^blob:/);
      assert.match(await page.locator('.vaccination-preview-name').innerText(), /CAMILLE-vaccination.pdf/);
      await page.evaluate(() => {
        const original = createPDF;
        createPDF = async (...args) => { const bytes = await original(...args); window.testFinalBytes = Array.from(bytes); return bytes; };
      });
      const popupEvent = context.waitForEvent('page'); await action(page, 'open-pdf').click();
      const popup = await popupEvent;
      await page.waitForFunction(() => window.testFinalBytes && previewUrl);
      await popup.waitForURL(/^blob:/);
      assert.equal(await popup.evaluate(() => window.opener === null), true);
      const result = await inspect(await page.evaluate(() => window.testFinalBytes));
      assert.equal(result.pages, 12); assert.deepEqual(result.annexes, ['camille', 'camille']);
      if (process.env.TEST_SCREENSHOT_DIR) await page.screenshot({ path: path.join(process.env.TEST_SCREENSHOT_DIR, 'vaccination-pages-desktop.png') });
    }, { nativeStorage: true });

    await test('fichier changé puis manquant : aucun PDF incomplet, réassociation explicite possible', async page => {
      await nativeFolder(page); await associate(page, 'camille');
      const before = await page.evaluate(() => JSON.stringify(db.children[0].vaccination)); let downloads = 0;
      page.on('download', () => downloads++);
      await page.evaluate(async () => {
        const handle = await window.testVaccinationDirectory.getFileHandle('CAMILLE-vaccination.pdf'), file = await handle.getFile(), bytes = new Uint8Array(await file.arrayBuffer());
        bytes[12] = bytes[12] === 65 ? 66 : 65; const writer = await handle.createWritable(); await writer.write(bytes); await writer.close();
      });
      await page.locator('[data-tab="pages"]').first().click(); await action(page, 'download-pdf').click();
      await page.locator('#error').waitFor({ state: 'visible' }); assert.match(await page.locator('#error').innerText(), /a changé/);
      assert.equal(downloads, 0);
      assert.equal(await page.evaluate(() => JSON.stringify(db.children[0].vaccination)), before);
      await page.locator('[data-tab="health"]').first().click(); await associate(page, 'camille');
      await page.waitForFunction(before => JSON.stringify(db.children[0].vaccination) !== before, before);
      await page.evaluate(() => window.testVaccinationDirectory.removeEntry('CAMILLE-vaccination.pdf'));
      await page.locator('[data-tab="pages"]').first().click(); await action(page, 'download-pdf').click();
      await page.locator('#error').waitFor({ state: 'visible' }); assert.match(await page.locator('#error').innerText(), /introuvable/);
      assert.equal(downloads, 0);
      await page.locator('#include-vaccination').uncheck();
      const noAnnex = await download(page, 'vaccination-indisponible-exclue');
      assert.equal(noAnnex.pages, 10);
    });

    await test('PDF illisible ou déjà associé refusé, retrait annulable sans supprimer le fichier', async page => {
      await nativeFolder(page); await associate(page, 'camille');
      const originals = await sourceHashes(page), before = await page.evaluate(() => JSON.stringify(db));
      await page.locator('#child-picker').selectOption('noe');
      await page.locator('#vaccination-file').selectOption(documents.camille.name);
      await action(page, 'vaccination-associate').click(); await page.locator('#error').waitFor({ state: 'visible' });
      assert.match(await page.locator('#error').innerText(), /déjà associé/);
      assert.equal(await page.evaluate(() => Object.hasOwn(db.children.find(c => c.id === 'noe'), 'vaccination')), false);
      await page.locator('#vaccination-file').selectOption('Illisible.pdf'); await action(page, 'vaccination-associate').click();
      await page.waitForFunction(() => !vaccinationBusy && document.querySelector('#error').textContent.includes('illisible'));
      await page.locator('#child-picker').selectOption('camille');
      await confirm(page, false, () => action(page, 'vaccination-remove').click());
      assert.equal(await page.evaluate(() => db.children[0].vaccination.path), documents.camille.name);
      await confirm(page, true, () => action(page, 'vaccination-remove').click());
      assert.equal(await page.evaluate(() => Object.hasOwn(db.children[0], 'vaccination')), false);
      assert.deepEqual(await sourceHashes(page), originals);
      assert.equal(JSON.parse(before).stays.length, await page.evaluate(() => db.stays.length));
    });

    await test('sélection simple : dossier à resélectionner après réouverture, associations intactes', async page => {
      await page.evaluate(() => { window.showDirectoryPicker = undefined; });
      const [firstChooser] = await Promise.all([page.waitForEvent('filechooser'), action(page, 'vaccination-folder').click()]);
      await firstChooser.setFiles(sourceDirectory);
      await page.waitForFunction(() => vaccinationStatus === 'ready');
      await associate(page, 'camille');
      const before = await page.evaluate(() => JSON.stringify(db.children[0].vaccination));
      await page.reload(); await page.locator('[data-tab="pages"]').first().click();
      await action(page, 'download-pdf').click(); await page.locator('#error').waitFor({ state: 'visible' });
      assert.match(await page.locator('#error').innerText(), /Choisissez le dossier/);
      assert.equal(await page.evaluate(() => JSON.stringify(db.children[0].vaccination)), before);
      await page.locator('[data-tab="health"]').first().click();
      await page.locator('details.vaccination-help > summary').click();
      const [secondChooser] = await Promise.all([page.waitForEvent('filechooser'), action(page, 'vaccination-folder-basic').click()]);
      await secondChooser.setFiles(sourceDirectory); await page.waitForFunction(() => vaccinationStatus === 'ready');
      assert.equal(await page.evaluate(() => JSON.stringify(db.children[0].vaccination)), before);
      await page.locator('[data-tab="pages"]').first().click();
      assert.equal((await download(page, 'vaccination-selection-simple')).pages, 12);
    });

    await test('accès au dossier refusé : message visible et aucune impression sans la vaccination cochée', async page => {
      await nativeFolder(page); await associate(page, 'camille');
      await page.evaluate(() => { vaccinationHandle = { queryPermission: async () => 'denied', requestPermission: async () => 'denied' }; });
      let downloads = 0; page.on('download', () => downloads++);
      await page.locator('[data-tab="pages"]').first().click(); await action(page, 'download-pdf').click();
      await page.locator('#error').waitFor({ state: 'visible' });
      assert.match(await page.locator('#error').innerText(), /Autorisez le dossier/); assert.equal(downloads, 0);
    });

    await test('fiche santé et annexe utilisables sur téléphone sans débordement', async page => {
      await nativeFolder(page); await associate(page, 'camille');
      for (const width of [390, 320]) {
        await page.setViewportSize({ width, height: 844 });
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      }
      if (process.env.TEST_SCREENSHOT_DIR) {
        await page.setViewportSize({ width: 390, height: 844 }); await page.locator('#vaccination-panel').scrollIntoViewIfNeeded();
        await page.screenshot({ path: path.join(process.env.TEST_SCREENSHOT_DIR, 'vaccination-health-mobile.png') });
      }
      await page.locator('[data-tab="pages"]').first().click();
      await page.locator('[data-preview="vaccination"]').click(); await page.locator('.vaccination-frame').waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    }, { viewport: { width: 390, height: 844 } });
    console.log(passed + ' groupes de tests vaccination réussis (PDF fictifs, file://, hors connexion).');
  } finally { await browser.close(); }
}
main().catch(error => { console.error(String(error.stack || error).slice(0, 5000)); process.exitCode = 1; });
