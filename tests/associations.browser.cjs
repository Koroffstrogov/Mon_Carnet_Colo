'use strict';

// Tests navigateur facultatifs : node tests/associations.browser.cjs
// Installer Playwright séparément, ou définir PLAYWRIGHT_MODULE_PATH vers son module.
// Le navigateur et son stockage sont éphémères. Aucune sauvegarde personnelle n'est lue.
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

let chromium;
try {
  ({ chromium } = require(process.env.PLAYWRIGHT_MODULE_PATH || 'playwright'));
} catch (error) {
  console.error('Playwright est requis pour ces tests facultatifs. Installez-le séparément ou définissez PLAYWRIGHT_MODULE_PATH.');
  process.exitCode = 1;
  return;
}

const url = pathToFileURL(path.resolve(__dirname, '..', 'Mon-carnet-colo.html')).href;
const childCard = (page, id) => page.locator(`[data-board-child="${id}"]`);
const stayCard = (page, id) => page.locator(`[data-board-stay="${id}"]`);
const link = (page, id) => page.locator(`svg [data-board-link="${id}"]`);
const action = (page, name) => page.locator(`[data-action="${name}"]`);

async function seed(page) {
  return page.evaluate(() => {
    clearTimeout(saveTimer);
    db = newDatabase();
    db.children = [
      { id: 'child-camille', person: { first: 'Camille', last: 'Exemple', p1Email: 'parent@example.test' }, health: { doctorPhone: '0102030405' }, photo: null },
      { id: 'child-noe', person: { first: 'Noé', last: 'Exemple' }, health: {}, photo: null },
      { id: 'child-lou', person: { first: 'Lou', last: 'Exemple' }, health: {}, photo: null }
    ];
    db.stays = [
      { id: 'stay-mer', centre: 'Colo mer', start: '2027-07-10', end: '2027-07-24' },
      { id: 'stay-montagne', centre: 'Colo montagne', start: '2027-08-02', end: '2027-08-16' },
      { id: 'stay-foret', centre: 'Colo forêt', start: '2027-08-18', end: '2027-08-25' }
    ];
    const camilleMer = associate(db, 'child-camille', 'stay-mer');
    const noeMer = associate(db, 'child-noe', 'stay-mer');
    const noeMontagne = associate(db, 'child-noe', 'stay-montagne');
    camilleMer.id = 'carnet-camille-mer';
    noeMer.id = 'carnet-noe-mer';
    noeMontagne.id = 'carnet-noe-montagne';
    camilleMer.auth.dataConsent = true;
    camilleMer.pack.base0 = 2;
    camilleMer.raw['Nom Enfant'] = 'Correction personnelle';
    camilleMer.raw['Nom Centre de vacacnes'] = 'Ancienne correction commune';
    noeMer.person.p1Email = 'autre-parent@example.test';
    db.currentChildId = 'child-camille';
    db.currentDossierId = camilleMer.id;
    db.currentStayId = 'stay-mer';
    validateDatabase(db);
    saveBlocked = false;
    stayDraft = null;
    boardChildId = 'child-camille';
    boardStayId = 'stay-mer';
    boardFocus = '';
    tab = 'stay';
    save(true);
    render();
    return JSON.parse(JSON.stringify(db));
  });
}

async function boardReady(page) {
  if (await page.evaluate(() => matchMedia('(max-width:700px)').matches)) {
    await page.locator('.board-mobile-links').waitFor({ state: 'visible' });
    return;
  }
  await page.waitForFunction(() => document.querySelectorAll('svg [data-board-link]').length === db.dossiers.length);
  await page.waitForFunction(() => [...document.querySelectorAll('path.board-link')].every(path => path.getTotalLength() > 0));
}

async function pair(page, childId, stayId) {
  await childCard(page, childId).click();
  await stayCard(page, stayId).click();
}

async function selectedPair(page) {
  return page.evaluate(() => ({ child: boardChildId, stay: boardStayId }));
}

async function currentSelection(page) {
  return page.evaluate(() => ({ child: db.currentChildId, stay: db.currentStayId, carnet: db.currentDossierId }));
}

async function openEditor(page) {
  const editor = page.locator('#stay-editor');
  if (!(await editor.getAttribute('open'))) {
    // L'attribut booléen open peut valoir une chaîne vide.
    if (!(await editor.evaluate(element => element.open))) await editor.locator('summary').click();
  }
  await page.locator('#stay-centre').waitFor({ state: 'visible' });
}

async function answerDialog(page, accept, run) {
  const pending = page.waitForEvent('dialog');
  const click = run();
  const dialog = await pending;
  assert.equal(dialog.type(), 'confirm');
  if (accept) await dialog.accept(); else await dialog.dismiss();
  await click;
  return dialog.message();
}

async function linkIds(page, selector = 'svg [data-board-link]') {
  await boardReady(page);
  return page.locator(selector).evaluateAll(elements => elements.map(element => element.dataset.boardLink).sort());
}

async function countIs(page, selector, count) {
  await page.waitForFunction(([selector, count]) => document.querySelectorAll(selector).length === count, [selector, count]);
  assert.equal(await page.locator(selector).count(), count);
}

async function main() {
  const launch = { headless: true };
  if (process.env.PLAYWRIGHT_EXECUTABLE_PATH) launch.executablePath = process.env.PLAYWRIGHT_EXECUTABLE_PATH;
  else launch.channel = process.env.PLAYWRIGHT_BROWSER_CHANNEL || 'chrome';
  const browser = await chromium.launch(launch);
  let passed = 0;

  async function test(name, run, viewport = { width: 1400, height: 1000 }) {
    const context = await browser.newContext({ viewport, offline: true });
    const page = await context.newPage();
    const errors = [], requests = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', request => { if (/^https?:/i.test(request.url())) requests.push(request.url()); });
    try {
      await page.goto(url);
      const original = await seed(page);
      await boardReady(page);
      await run(page, original);
      assert.deepEqual(errors, [], 'Aucune erreur JavaScript attendue');
      assert.deepEqual(requests, [], 'Aucune requête HTTP/HTTPS attendue, même hors connexion');
      passed++;
      console.log(`OK ${name}`);
    } finally {
      await context.close();
    }
  }

  try {
    await test('trois liaisons exactes, enfants et séjours sans association visibles', async page => {
      assert.equal(await page.locator('[data-board-child]').count(), 3);
      assert.equal(await page.locator('[data-board-stay]').count(), 3);
      assert.deepEqual(await linkIds(page), ['carnet-camille-mer', 'carnet-noe-mer', 'carnet-noe-montagne']);
      assert.match(await childCard(page, 'child-lou').innerText(), /Lou/);
      assert.match(await stayCard(page, 'stay-foret').innerText(), /forêt/);
      const paths = await page.locator('path.board-link').evaluateAll(elements => elements.map(element => ({
        length: element.getTotalLength(), marker: element.getAttribute('marker-end'), display: getComputedStyle(element).display
      })));
      assert.equal(paths.length, 3);
      assert.ok(paths.every(item => item.length > 0 && item.marker && item.display !== 'none'), 'Les flèches sont dessinées avec une pointe');
    });

    await test('sélection et surlignage sans modifier le carnet actuellement ouvert', async page => {
      const before = await currentSelection(page);
      await childCard(page, 'child-noe').click();
      assert.equal(await childCard(page, 'child-noe').getAttribute('aria-pressed'), 'true');
      await countIs(page, 'path.board-link.is-active', 2);
      await countIs(page, 'path.board-link.is-muted', 1);
      await stayCard(page, 'stay-montagne').click();
      assert.equal(await stayCard(page, 'stay-montagne').getAttribute('aria-pressed'), 'true');
      await countIs(page, 'svg [data-board-link="carnet-noe-montagne"] path.board-link.is-active', 1);
      await countIs(page, 'path.board-link.is-active', 1);
      assert.deepEqual(await currentSelection(page), before);
    });

    await test('nouveau carnet unique puis réouverture du même carnet', async (page, original) => {
      await pair(page, 'child-lou', 'stay-foret');
      await action(page, 'board-create-carnet').click();
      const created = await page.evaluate(() => db.dossiers.filter(d => d.childId === 'child-lou' && d.stayId === 'stay-foret'));
      assert.equal(created.length, 1);
      assert.equal(await page.evaluate(() => db.dossiers.length), 4);
      if (!(await action(page, 'board-open-carnet').count())) await page.locator('[data-tab="stay"]').first().click();
      await pair(page, 'child-lou', 'stay-foret');
      assert.equal(await action(page, 'board-create-carnet').count(), 0);
      await action(page, 'board-open-carnet').click();
      assert.equal((await currentSelection(page)).carnet, created[0].id);
      assert.equal(await page.evaluate(() => db.dossiers.length), 4);
      assert.deepEqual(await page.evaluate(() => db.children), original.children);
      assert.deepEqual(await page.evaluate(() => db.dossiers.filter(d => d.id !== db.currentDossierId)), original.dossiers);
    });

    await test('clic sur une flèche sélectionne la paire et ouvre le bon carnet sur demande', async page => {
      const before = await currentSelection(page);
      // Une position explicite vise le trait, y compris lorsque la courbe possède un grand rectangle englobant.
      const point = await link(page, 'carnet-noe-montagne').locator('path.board-link').evaluate(element => {
        const point = element.getPointAtLength(element.getTotalLength() / 2);
        const transformed = new DOMPoint(point.x, point.y).matrixTransform(element.getScreenCTM());
        return { x: transformed.x, y: transformed.y };
      });
      await page.mouse.click(point.x, point.y);
      assert.deepEqual(await selectedPair(page), { child: 'child-noe', stay: 'stay-montagne' });
      assert.deepEqual(await currentSelection(page), before);
      assert.equal(await childCard(page, 'child-noe').getAttribute('aria-pressed'), 'true');
      assert.equal(await stayCard(page, 'stay-montagne').getAttribute('aria-pressed'), 'true');
      await action(page, 'board-open-carnet').click();
      assert.deepEqual(await currentSelection(page), { child: 'child-noe', stay: 'stay-montagne', carnet: 'carnet-noe-montagne' });
      assert.equal(await page.evaluate(() => tab), 'child');
    });

    await test('cartes, flèches et ouverture utilisables au clavier', async page => {
      await childCard(page, 'child-noe').focus();
      await page.keyboard.press('Enter');
      assert.equal((await selectedPair(page)).child, 'child-noe');
      assert.equal(await page.evaluate(() => document.activeElement.dataset.boardChild), 'child-noe');
      await page.keyboard.press('Tab');
      assert.equal(await page.evaluate(() => document.activeElement.dataset.boardChild), 'child-lou');
      await countIs(page, 'path.board-link.is-active', 2);
      await stayCard(page, 'stay-montagne').focus();
      await page.keyboard.press('Enter');
      assert.equal(await page.evaluate(() => document.activeElement.dataset.boardStay), 'stay-montagne');
      await page.keyboard.press('Tab');
      assert.equal(await page.evaluate(() => document.activeElement.dataset.boardStay), 'stay-foret');
      await link(page, 'carnet-noe-montagne').focus();
      await page.keyboard.press('Enter');
      assert.deepEqual(await selectedPair(page), { child: 'child-noe', stay: 'stay-montagne' });
      assert.equal(await page.evaluate(() => document.activeElement.dataset.action), 'board-open-carnet');
      await page.keyboard.press('Enter');
      assert.equal((await currentSelection(page)).carnet, 'carnet-noe-montagne');
    });

    await test('retrait annulable puis confirmé, autres informations conservées', async (page, original) => {
      await pair(page, 'child-noe', 'stay-montagne');
      await answerDialog(page, false, () => action(page, 'board-remove-carnet').click());
      assert.deepEqual(await page.evaluate(() => db), original);
      await answerDialog(page, true, () => action(page, 'board-remove-carnet').click());
      const after = await page.evaluate(() => db);
      assert.deepEqual(after.children, original.children);
      assert.deepEqual(after.stays, original.stays);
      assert.deepEqual(after.signatures, original.signatures);
      assert.deepEqual(after.dossiers, original.dossiers.filter(d => d.id !== 'carnet-noe-montagne'));
      assert.deepEqual(await linkIds(page), ['carnet-camille-mer', 'carnet-noe-mer']);
    });

    await test('suppression depuis la fiche : confirmation détaillée, annulation et conservation des autres enfants', async (page, original) => {
      await page.locator('[data-tab="child"]').first().click();
      await page.locator('#child-picker').selectOption('child-noe');
      const before = await page.evaluate(() => JSON.stringify(db));
      const message = await answerDialog(page, false, () => action(page, 'delete-child').click());
      assert.match(message, /Noé Exemple/);
      assert.match(message, /2 carnets seront également supprimés/);
      assert.match(message, /Colo mer.*10\/07\/2027.*24\/07\/2027/);
      assert.match(message, /Colo montagne.*02\/08\/2027.*16\/08\/2027/);
      assert.ok(!message.includes('Colo forêt'));
      assert.equal(await page.evaluate(() => JSON.stringify(db)), before);
      assert.equal(await page.evaluate(() => localStorage.getItem(STORAGE_V2)), before);
      await answerDialog(page, true, () => action(page, 'delete-child').click());
      const after = await page.evaluate(() => db);
      assert.deepEqual(after.children, original.children.filter(c => c.id !== 'child-noe'));
      assert.deepEqual(after.dossiers, original.dossiers.filter(d => d.childId !== 'child-noe'));
      assert.deepEqual(after.stays, original.stays);
      assert.deepEqual(after.signatures, original.signatures);
      assert.equal(await page.locator('#person-first').inputValue(), 'Camille');
      assert.equal(await page.evaluate(() => document.activeElement.id), 'person-first');
      await page.locator('[data-tab="stay"]').first().click();
      assert.equal(await childCard(page, 'child-noe').count(), 0);
      assert.deepEqual(await linkIds(page), ['carnet-camille-mer']);
      await page.reload();
      assert.deepEqual(await page.evaluate(() => db), after);
    });

    await test('suppression d’un enfant sans carnet utilisable sur téléphone', async (page, original) => {
      await page.locator('[data-tab="child"]').first().click();
      await page.locator('#child-picker').selectOption('child-lou');
      const message = await answerDialog(page, true, () => action(page, 'delete-child').click());
      assert.match(message, /Aucun carnet n’est associé/);
      const after = await page.evaluate(() => db);
      assert.deepEqual(after.children, original.children.filter(c => c.id !== 'child-lou'));
      assert.deepEqual(after.dossiers, original.dossiers);
      assert.deepEqual(after.stays, original.stays);
      assert.equal(await page.locator('[data-action="delete-child"]').isVisible(), true);
      const geometry = await page.evaluate(() => ({ width: innerWidth, scroll: document.documentElement.scrollWidth }));
      assert.ok(geometry.scroll <= geometry.width);
    }, { width: 390, height: 844 });

    await test('dernier enfant supprimé : fiche vierge, séjours conservés et sauvegarde restaurable', async (page, original) => {
      await page.evaluate(() => {
        db.children = db.children.filter(c => c.id === 'child-camille');
        db.dossiers = db.dossiers.filter(d => d.childId === 'child-camille');
        save(true); setTab('child');
      });
      const message = await answerDialog(page, true, () => action(page, 'delete-child').click());
      assert.match(message, /1 carnet sera également supprimé/);
      assert.match(message, /fiche enfant vierge sera créée/);
      const after = await page.evaluate(() => db);
      assert.equal(after.children.length, 1);
      assert.notEqual(after.children[0].id, 'child-camille');
      assert.deepEqual(after.children[0].person, {});
      assert.deepEqual(after.children[0].health, {});
      assert.equal(after.children[0].photo, null);
      assert.equal(after.dossiers.length, 0);
      assert.deepEqual(after.stays, original.stays);
      assert.equal(await page.locator('#person-first').inputValue(), '');
      await page.reload();
      assert.deepEqual(await page.evaluate(() => validateDatabase(parseBackup(localStorage.getItem(STORAGE_V2)))), after);
      await page.locator('[data-tab="stay"]').first().click();
      assert.equal(await page.locator('[data-board-stay]').count(), 3);
      assert.deepEqual(await linkIds(page), []);
    });

    await test('modification du séjour partagé propagée aux deux carnets', async (page, original) => {
      await stayCard(page, 'stay-mer').click();
      await openEditor(page);
      await page.locator('#stay-centre').fill('Colo mer mise à jour');
      await page.locator('#stay-start').fill('2027-07-11');
      await page.locator('#stay-end').fill('2027-07-25');
      await action(page, 'save-stay').click();
      const shared = await page.evaluate(() => db.dossiers.filter(d => d.stayId === 'stay-mer').map(d => resolveCarnet(db, d)));
      assert.equal(shared.length, 2);
      for (const carnet of shared) {
        assert.equal(carnet.stay.centre, 'Colo mer mise à jour');
        assert.equal(carnet.stay.start, '2027-07-11');
        assert.equal(carnet.stay.end, '2027-07-25');
        assert.ok(!Object.hasOwn(carnet.raw, 'Nom Centre de vacacnes'));
        const before = original.dossiers.find(d => d.id === carnet.id);
        for (const key of ['person', 'health', 'auth', 'pack', 'signature']) assert.deepEqual(carnet[key], before[key]);
      }
      assert.equal(shared[0].raw['Nom Enfant'], 'Correction personnelle');
      assert.deepEqual(await page.evaluate(() => db.children), original.children);
      assert.equal(await page.evaluate(() => db.dossiers.length), 3);
    });

    await test('brouillon protégé avant sélection interne d’un enfant ou séjour', async page => {
      await openEditor(page);
      await page.locator('#stay-centre').fill('Brouillon à conserver');
      await answerDialog(page, false, () => childCard(page, 'child-noe').click());
      assert.deepEqual(await selectedPair(page), { child: 'child-camille', stay: 'stay-mer' });
      assert.equal(await page.locator('#stay-centre').inputValue(), 'Brouillon à conserver');
      await answerDialog(page, false, () => stayCard(page, 'stay-montagne').click());
      assert.deepEqual(await selectedPair(page), { child: 'child-camille', stay: 'stay-mer' });
      assert.equal(await page.locator('#stay-centre').inputValue(), 'Brouillon à conserver');
      await answerDialog(page, true, () => stayCard(page, 'stay-montagne').click());
      assert.equal((await selectedPair(page)).stay, 'stay-montagne');
      assert.equal(await page.evaluate(() => db.stays.find(s => s.id === 'stay-mer').centre), 'Colo mer');
      await openEditor(page);
      assert.equal(await page.locator('#stay-centre').inputValue(), 'Colo montagne');
    });

    await test('nouveau séjour enregistré sans association automatique', async page => {
      await action(page, 'create-stay').click();
      assert.equal(await page.locator('#stay-editor').evaluate(element => element.open), true);
      await page.locator('#stay-centre').fill('Colo des étoiles');
      await page.locator('#stay-start').fill('2027-09-01');
      await page.locator('#stay-end').fill('2027-09-08');
      await action(page, 'save-stay').click();
      assert.equal(await page.evaluate(() => db.stays.length), 4);
      assert.equal(await page.evaluate(() => db.dossiers.length), 3);
      const id = await page.evaluate(() => db.stays.find(s => s.centre === 'Colo des étoiles').id);
      assert.equal(await stayCard(page, id).count(), 1);
      assert.equal(await page.evaluate(id => db.dossiers.filter(d => d.stayId === id).length, id), 0);
    });

    await test('vue mobile sans débordement et liste des liens utilisable', async page => {
      const geometry = await page.evaluate(() => ({ width: document.documentElement.clientWidth, scroll: document.documentElement.scrollWidth }));
      assert.ok(geometry.scroll <= geometry.width + 1, `Débordement horizontal : ${geometry.scroll} > ${geometry.width}`);
      for (const selector of ['[data-board-child="child-noe"]', '[data-board-stay="stay-montagne"]']) {
        const box = await page.locator(selector).boundingBox();
        assert.ok(box && box.width >= 44 && box.height >= 44, 'Les cartes gardent une cible tactile lisible');
      }
      await childCard(page, 'child-noe').click();
      const mobileLinks = page.locator('.board-mobile-links [data-board-link]');
      assert.equal(await mobileLinks.count(), 2);
      assert.match(await mobileLinks.allInnerTexts().then(texts => texts.join(' ')), /Colo mer/);
      assert.match(await mobileLinks.allInnerTexts().then(texts => texts.join(' ')), /Colo montagne/);
      await page.locator('.board-mobile-links [data-board-link="carnet-noe-montagne"]').click();
      assert.deepEqual(await selectedPair(page), { child: 'child-noe', stay: 'stay-montagne' });
      await action(page, 'board-open-carnet').click();
      assert.equal((await currentSelection(page)).carnet, 'carnet-noe-montagne');
      await page.locator('[data-tab="stay"]').first().click();
      await pair(page, 'child-lou', 'stay-foret');
      await action(page, 'board-create-carnet').click();
      assert.equal(await page.evaluate(() => db.dossiers.filter(d => d.childId === 'child-lou' && d.stayId === 'stay-foret').length), 1);
    }, { width: 390, height: 844 });

    await test('rechargement hors connexion avec données identiques et flèches retrouvées', async (page, original) => {
      await pair(page, 'child-noe', 'stay-montagne');
      await page.reload();
      assert.deepEqual(await page.evaluate(() => db), original);
      await page.locator('[data-tab="stay"]').first().click();
      await boardReady(page);
      assert.deepEqual(await linkIds(page), ['carnet-camille-mer', 'carnet-noe-mer', 'carnet-noe-montagne']);
      assert.equal(await page.evaluate(() => JSON.stringify(validateDatabase(parseBackup(localStorage.getItem(STORAGE_V2))))), JSON.stringify(original));
    });

    console.log(`${passed} groupes de tests navigateur réussis (données fictives, file://, hors connexion).`);
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
