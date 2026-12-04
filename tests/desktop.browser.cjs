'use strict';

// Parcours desktop, dans le même environnement éphémère et hors connexion que la QA.
// Aucun profil personnel, fichier médical ni presse-papiers réel n'est ouvert.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { isolatedContext } = require('./visual-qa.cjs');
const { fixture, seedBrowser } = require('./visual-qa/fixtures.cjs');
const { measureBrowser } = require('./visual-qa/measure.cjs');
const { dependency, hash } = require('./visual-qa/report.cjs');
const { chromium } = dependency('playwright', process.env.PLAYWRIGHT_MODULE_PATH);
const app = path.resolve(__dirname, '..', 'Mon-carnet-colo.html');
const url = pathToFileURL(app).href;
let passed = 0;

async function navigate(page, tab) {
  await page.locator('#nav [data-tab="' + tab + '"]').click();
  await page.locator('#nav [aria-current="page"][data-tab="' + tab + '"]').waitFor();
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
}

async function documentY(locator) {
  return locator.evaluate(element => element.getBoundingClientRect().top + window.scrollY);
}

async function nearTop(page, tab, selector, limit = 500) {
  await navigate(page, tab);
  const control = page.locator(selector);
  assert.equal(await control.isVisible(), true, tab + ' : premier champ visible');
  const y = await documentY(control);
  assert(y < limit, tab + ' : premier champ trop bas (' + Math.round(y) + ' px)');
  const metrics = await page.evaluate(measureBrowser);
  assert.equal(metrics.horizontalOverflow, false, tab + ' : pas de défilement horizontal');
  assert.deepEqual(metrics.overflow, [], tab + ' : contrôles dans la largeur disponible');
  assert.deepEqual(metrics.fixedClipping, [], tab + ' : commandes fixes accessibles');
  return y;
}

function detailsWith(page, selector) {
  return page.locator('details').filter({ has: page.locator(selector) });
}

async function main() {
  const launch = { headless: true };
  if (process.env.PLAYWRIGHT_EXECUTABLE_PATH) launch.executablePath = process.env.PLAYWRIGHT_EXECUTABLE_PATH;
  else launch.channel = process.env.PLAYWRIGHT_BROWSER_CHANNEL || 'chrome';
  const sourceHash = hash(await fs.readFile(app)), browser = await chromium.launch(launch);
  async function test(name, run, viewport = { width: 1440, height: 1000 }) {
    const errors = [], context = await isolatedContext(browser, name, viewport, errors);
    try {
      const page = await context.newPage(); page.setDefaultTimeout(12000);
      await page.goto(url); assert.equal(new URL(page.url()).protocol, 'file:');
      await page.evaluate(seedBrowser, fixture);
      await run(page);
      assert.equal(await page.locator('#error').isVisible(), false, 'Aucune erreur applicative');
      assert.deepEqual(errors, [], 'Aucune erreur JavaScript ni tentative réseau');
      passed++; console.log('OK ' + name);
    } finally { await context.close(); }
  }
  try {
    for (const viewport of [{ width: 1440, height: 1000 }, { width: 1024, height: 768 }]) {
      await test('premiers champs et identité accessibles en ' + viewport.width + ' × ' + viewport.height, async page => {
        const before = await page.evaluate(() => ({ dossiers: JSON.stringify(db.dossiers), count: selectedPageCount(db, current()) }));
        await nearTop(page, 'child', '#person-first');
        assert.equal(await page.locator('#person-first').evaluate(element => !!(element.compareDocumentPosition(document.querySelector('#child-photo')) & Node.DOCUMENT_POSITION_FOLLOWING)), true, 'Identité avant la photo');
        assert.equal(await page.locator('#child-photo').evaluate(element => element.open), false, 'Photo repliée initialement');
        await nearTop(page, 'health', '#health-treatment');
        await nearTop(page, 'pack', '#pack-base0', 600);
        await nearTop(page, 'signature', '#signature-name');
        assert(await documentY(page.locator('#signature-name')) < await documentY(page.locator('#signature-primary')), 'Créer la première signature avant les emplacements vides');
        await navigate(page, 'pages');
        assert.deepEqual(await page.evaluate(() => ({ dossiers: JSON.stringify(db.dossiers), count: selectedPageCount(db, current()) })), before, 'Navigation sans modification des carnets ni du nombre de pages');
      }, viewport);
    }

    await test('contexte compact : choix du carnet sans perdre enfant, dates et données', async page => {
      const untouched = await page.evaluate(() => JSON.stringify({ children: db.children, stays: db.stays, dossiers: db.dossiers }));
      await page.locator('#dossier-picker').selectOption('qa-camille-qa-montagne');
      assert.equal(await page.locator('#child-picker').inputValue(), 'qa-camille');
      assert.equal(await page.locator('#dossier-picker').inputValue(), 'qa-camille-qa-montagne');
      assert.match(await page.locator('#dossier-picker option:checked').innerText(), /Colo montagne/);
      assert.equal(await page.locator('#stay-dates').isVisible(), true);
      assert.match(await page.locator('#stay-dates').innerText(), /2027.*→.*2027/, 'Les deux dates sont visibles hors de la liste déroulante');
      await page.locator('#dossier-picker').selectOption('qa-camille-qa-mer');
      assert.equal(await page.evaluate(() => JSON.stringify({ children: db.children, stays: db.stays, dossiers: db.dossiers })), untouched);
      await page.locator('.top-actions [data-action="go-pages"]').click();
      assert.equal(await page.evaluate(() => tab), 'pages');
      assert.equal(await page.evaluate(() => current().id), 'qa-camille-qa-mer');
    });

    await test('blocs secondaires : coordonnées présentes conservées et nouveau responsable mémorisé', async page => {
      const otherCarnets = await page.evaluate(() => JSON.stringify(db.dossiers.filter(d => d.id !== db.currentDossierId)));
      assert.equal(await page.locator('#second-parent').evaluate(element => element.open), false);
      assert.equal(await page.locator('#insurance-section').evaluate(element => element.open), true, 'Assurance existante immédiatement visible');
      assert.equal(await page.locator('#person-insurance').inputValue(), 'Assurance Exemple');
      await page.locator('#second-parent > summary').click();
      await page.locator('#person-p2First').fill('Sam');
      await page.locator('#person-p2Mobile').fill('0600000000');
      await page.locator('#second-parent > summary').click();
      await navigate(page, 'health'); await navigate(page, 'child');
      assert.equal(await page.locator('#second-parent').evaluate(element => element.open), true, 'Coordonnées remplies accessibles à la reprise');
      assert.equal(await page.locator('#person-p2First').inputValue(), 'Sam');
      assert.equal(await page.locator('#person-p2Mobile').inputValue(), '0600000000');
      assert.equal(await page.locator('#person-insurance').inputValue(), 'Assurance Exemple');
      assert.deepEqual(await page.evaluate(() => ({ current: current().person.p2First, profile: child().person.p2First })), { current: 'Sam', profile: 'Sam' });
      assert.equal(await page.evaluate(() => JSON.stringify(db.dossiers.filter(d => d.id !== db.currentDossierId))), otherCarnets, 'Les autres carnets conservent leurs coordonnées');
      assert.equal(await page.evaluate(() => { save(true); return validateDatabase(parseBackup(localStorage.getItem(STORAGE_V2))).version; }), 2, 'Sauvegarde v2 toujours relisible');
    });

    await test('raccourci vaccination : accès direct au PDF sans changer son association', async page => {
      await navigate(page, 'health');
      const before = await page.evaluate(() => ({ vaccination: { ...child().vaccination }, pages: selectedPageCount(db, current()), dossiers: JSON.stringify(db.dossiers) }));
      const shortcut = page.locator('[data-action="jump-vaccination"]');
      assert.equal(await shortcut.isVisible(), true);
      assert(await documentY(shortcut) < 500, 'Raccourci accessible au début de la fiche santé');
      await shortcut.click();
      assert.equal(await page.locator('#vaccination-file').isVisible(), true);
      assert.equal(await page.locator('#vaccination-file').evaluate(element => document.activeElement === element), true, 'Choix du PDF focalisé');
      assert.equal(await page.locator('#vaccination-file').inputValue(), 'qa-camille-vaccination.pdf');
      assert.deepEqual(await page.evaluate(() => ({ vaccination: { ...child().vaccination }, pages: selectedPageCount(db, current()), dossiers: JSON.stringify(db.dossiers) })), before);
      assert.equal(await page.evaluate(() => tab), 'health');
    });

    await test('raccourci vaccination actualisé immédiatement après retrait et réassociation du PDF', async page => {
      await navigate(page, 'health');
      const before = await page.evaluate(() => ({ database: JSON.stringify(db), count: selectedPageCount(db, current()), files: [...vaccinationFiles.keys()] }));
      assert.match(await page.locator('#vaccination-shortcut').innerText(), /2 pages associées/);
      // Le seul dialogue autorisé est la confirmation du retrait de ce PDF fictif.
      const guard = page.listeners('dialog'); page.removeAllListeners('dialog');
      try {
        const pending = page.waitForEvent('dialog');
        const removal = page.locator('[data-action="vaccination-remove"]').click();
        const dialog = await pending;
        assert.equal(dialog.type(), 'confirm');
        assert.match(dialog.message(), /Retirer l’association du PDF de vaccination de Camille/);
        await dialog.accept(); await removal;
      } finally {
        for (const listener of guard) page.on('dialog', listener);
      }
      assert.match(await page.locator('#vaccination-shortcut').innerText(), /aucun PDF associé/);
      assert.equal(await page.locator('#vaccination-shortcut [data-action="jump-vaccination"]').innerText(), 'Associer le PDF de vaccination');
      assert.equal(await page.evaluate(() => selectedPageCount(db, current())), before.count - 2);
      assert.deepEqual(await page.evaluate(() => [...vaccinationFiles.keys()]), before.files, 'Le PDF fictif reste disponible après retrait de son association');
      await page.locator('#vaccination-file').selectOption('qa-camille-vaccination.pdf');
      await page.locator('[data-action="vaccination-associate"]').click();
      await page.waitForFunction(() => !vaccinationBusy && child().vaccination?.pages === 2);
      assert.match(await page.locator('#vaccination-shortcut').innerText(), /2 pages associées/);
      assert.equal(await page.locator('#vaccination-shortcut [data-action="jump-vaccination"]').innerText(), 'Voir / modifier le PDF');
      assert.deepEqual(await page.evaluate(() => ({ database: JSON.stringify(db), count: selectedPageCount(db, current()), files: [...vaccinationFiles.keys()] })), before, 'Association et nombre de pages restaurés sans toucher aux autres enfants ou carnets');
    });

    await test('trousseau complémentaire replié : saisie, navigation, sauvegarde et impression préservées', async page => {
      await navigate(page, 'pack');
      const extra = detailsWith(page, '#pack-extra0');
      assert.equal(await extra.count(), 1, 'Une section complémentaire dépliable');
      assert.equal(await extra.evaluate(element => element.open), false, 'Complémentaire replié initialement');
      await page.locator('#pack-base0').selectOption('2');
      await page.locator('#pack-other').fill('Sac de linge fictif');
      await extra.locator(':scope > summary').click();
      await page.locator('#pack-extra0').selectOption('3');
      await page.locator('#pack-extraOther').fill('Accessoire fictif de montagne');
      await extra.locator(':scope > summary').click();
      assert.equal(await page.locator('#pack-extra0').isVisible(), false);
      const expected = await page.evaluate(() => {
        save(true);
        return { pack: { ...current().pack }, pages: selectedPageCount(db, current()),
          printable: valuesFor(view()), otherCarnets: db.dossiers.filter(d => d.id !== db.currentDossierId) };
      });
      assert.equal(expected.pack.base0, '2'); assert.equal(expected.pack.extra0, '3');
      assert.equal(expected.pack.extraOther, 'Accessoire fictif de montagne');
      assert.equal(expected.printable['Liste déroulante 81'], '3');
      assert.equal(expected.printable['Champ de texte 18'], 'Accessoire fictif de montagne');
      await navigate(page, 'health'); await navigate(page, 'pack');
      if (!(await extra.evaluate(element => element.open))) await extra.locator(':scope > summary').click();
      assert.equal(await page.locator('#pack-extra0').inputValue(), '3');
      assert.equal(await page.locator('#pack-extraOther').inputValue(), 'Accessoire fictif de montagne');
      await page.reload(); await navigate(page, 'pack');
      if (!(await extra.evaluate(element => element.open))) await extra.locator(':scope > summary').click();
      assert.equal(await page.locator('#pack-base0').inputValue(), '2');
      assert.equal(await page.locator('#pack-extra0').inputValue(), '3');
      assert.equal(await page.locator('#pack-other').inputValue(), 'Sac de linge fictif');
      assert.equal(await page.locator('#pack-extraOther').inputValue(), 'Accessoire fictif de montagne');
      assert.deepEqual(await page.evaluate(() => ({ pack: { ...current().pack }, pages: selectedPageCount(db, current()),
        printable: valuesFor(view()), otherCarnets: db.dossiers.filter(d => d.id !== db.currentDossierId) })), expected);
    });

    await test('création d’une signature fictive puis application au seul carnet courant', async page => {
      await navigate(page, 'signature');
      assert.equal(await page.evaluate(() => db.signatures.length), 0);
      await page.locator('#signature-name').fill('Signature fictive de démonstration');
      const canvas = page.locator('#signature-canvas'); await canvas.scrollIntoViewIfNeeded();
      const box = await canvas.boundingBox(); assert(box);
      await page.mouse.move(box.x + 30, box.y + 45); await page.mouse.down();
      await page.mouse.move(box.x + 100, box.y + 70, { steps: 5 });
      await page.mouse.move(box.x + 170, box.y + 35, { steps: 5 }); await page.mouse.up();
      await page.locator('[data-action="save-signature"]').click();
      assert.equal(await page.evaluate(() => db.signatures.length), 1);
      const signature = await page.evaluate(() => db.signatures[0].id);
      await page.locator('#signature-primary').selectOption(signature);
      await page.locator('[data-apply-signature="primary"]').click();
      assert.deepEqual(await page.evaluate(() => ({ name: current().signature.primary.name,
        others: db.dossiers.filter(d => d.id !== db.currentDossierId).every(d => !d.signature.primary) })),
      { name: 'Signature fictive de démonstration', others: true });
      await page.locator('#signature-placement > summary').click();
      await page.locator('[data-action="preview-signature"]').click();
      assert.equal(await page.evaluate(() => tab), 'pages');
      assert.equal(await page.evaluate(() => previewPage), 12);
    });

    await test('vérification compacte du mail : destinations éditables et absence d’import implicite', async page => {
      await navigate(page, 'access');
      const before = await page.evaluate(() => JSON.stringify(db));
      await page.locator('[data-action="access-paste-mail"]').click();
      await page.locator('#access-mail-text').fill(fixture.mail);
      await page.locator('[data-action="access-analyze-mail"]').click();
      await page.locator('#access-mail-results').waitFor({ state: 'visible' });
      assert.equal(await page.locator('[data-mail-entry]').count(), 2);
      assert.equal(await page.locator('[data-mail-target="0"]').inputValue(), 'qa-camille-qa-mer');
      assert.equal(await page.locator('[data-mail-target="1"]').inputValue(), 'qa-noe-qa-mer');
      assert.equal(await page.locator('[data-mail-entry] input[type="password"]').count(), 2, 'Mots de passe toujours masqués');
      assert.equal(await page.evaluate(() => JSON.stringify(db)), before, 'Analyse seule sans modification des accès');
      await page.locator('[data-mail-target="1"]').selectOption('qa-camille-qa-mer');
      assert.equal(await page.locator('[data-action="access-import-mail"]').isDisabled(), true, 'Doublon de destination bloqué');
      await page.locator('[data-mail-target="1"]').selectOption('qa-noe-qa-mer');
      assert.equal(await page.locator('[data-action="access-import-mail"]').isEnabled(), true);
      await page.locator('[data-action="access-cancel-mail"]').click();
      assert.equal(await page.evaluate(() => JSON.stringify(db)), before, 'Annulation sans modification des accès');
    }, { width: 1024, height: 768 });
  } finally {
    await browser.close();
    assert.equal(hash(await fs.readFile(app)), sourceHash, 'Source HTML inchangée par les tests');
  }
  console.log(passed + ' groupes de vérifications desktop réussis.');
}

main().catch(error => { console.error(error.stack || error.message); process.exitCode = 1; });
