'use strict';

// Tests facultatifs : node tests/access.browser.cjs
// Données fictives uniquement. Les connexions sont interceptées, sans contacter le site.
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
let chromium;
try { ({ chromium } = require(process.env.PLAYWRIGHT_MODULE_PATH || 'playwright')); }
catch { console.error('Playwright est requis : installer le module séparément ou définir PLAYWRIGHT_MODULE_PATH.'); process.exitCode = 1; return; }

const url = pathToFileURL(path.resolve(__dirname, '..', 'Mon-carnet-colo.html')).href;
const login = 'https://www.regardemonsejour.com/index.php';
const form = (page, id) => page.locator(`[data-access-login="${id}"]`);
const action = (page, name) => page.locator(`[data-action="${name}"]`);
const fakePassword = 'code-fictif&+@/#%\'"é<>';
const mail = (first = 'Camille', stay = 'Colo mer', password = fakePassword) => [
  'Bonjour, accès fictifs pour les tests uniquement.',
  'Prénom : ' + first, 'Nom : Exemple', 'Séjour : ' + stay,
  'Identifiant de connexion (organisateur) : organisateur-fictif',
  'Mot de passe : ' + password, '', 'Fin du message fictif.'
].join('\n');

async function pasteMail(page, text, allowed = true) {
  // Ce faux presse-papiers évite toute lecture du presse-papiers de l’utilisateur.
  await page.evaluate(({ text, allowed }) => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { readText: async () => {
        if (!allowed) throw new DOMException('Lecture refusée pour le test', 'NotAllowedError');
        return text;
      } }
    });
  }, { text, allowed });
  await action(page, 'access-paste-mail').click();
  await page.locator('#access-mail-dialog').waitFor({ state: 'visible' });
  if (!allowed) {
    assert.match(await page.locator('#access-mail-hint').innerText(), /Ctrl \+ V/);
    await page.locator('#access-mail-text').fill(text);
  }
}

async function seed(page) {
  await page.evaluate(() => {
    clearTimeout(saveTimer); db = newDatabase();
    db.children = [
      { id: 'child-a', person: { first: 'Camille', last: 'Exemple' }, health: {}, photo: null },
      { id: 'child-b', person: { first: 'Noé', last: 'Exemple' }, health: {}, photo: null },
      { id: 'child-empty', person: { first: 'Lou', last: 'Exemple' }, health: {}, photo: null }
    ];
    db.stays = [
      { id: 'sea', centre: 'Colo mer', start: '2027-07-10', end: '2027-07-24' },
      { id: 'mountain', centre: 'Colo montagne', start: '2027-08-02', end: '2027-08-16' },
      { id: 'forest', centre: 'Colo forêt', start: '', end: '' }
    ];
    associate(db, 'child-a', 'sea').id = 'a-sea';
    associate(db, 'child-b', 'sea').id = 'b-sea';
    associate(db, 'child-a', 'mountain').id = 'a-mountain';
    db.currentChildId = 'child-a'; db.currentDossierId = 'a-sea'; db.currentStayId = 'sea';
    stayDraft = null; saveBlocked = false; save(true); setTab('access');
  });
}

async function credentials(page, id, organizer, password) {
  await form(page, id).locator('[name="orga"]').fill(organizer);
  await form(page, id).locator('[name="mdpFamSejour"]').fill(password);
}

async function confirm(page, accept, run) {
  const pending = page.waitForEvent('dialog'), operation = run();
  const dialog = await pending; assert.equal(dialog.type(), 'confirm');
  const text = dialog.message();
  if (accept) await dialog.accept(); else await dialog.dismiss();
  await operation; return text;
}

async function main() {
  const options = { headless: true };
  if (process.env.PLAYWRIGHT_EXECUTABLE_PATH) options.executablePath = process.env.PLAYWRIGHT_EXECUTABLE_PATH;
  else options.channel = process.env.PLAYWRIGHT_BROWSER_CHANNEL || 'chrome';
  const browser = await chromium.launch(options); let passed = 0;
  async function test(name, run, settings = {}) {
    const context = await browser.newContext({ offline: true, viewport: settings.viewport || { width: 1400, height: 1000 } });
    const errors = [], requests = [];
    await context.route(/^https?:\/\//, async route => {
      const request = route.request();
      requests.push({ url: request.url(), method: request.method(), body: request.postData() });
      if (settings.login && request.url() === login && request.method() === 'POST') {
        await route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>Connexion simulée</title><p>Test sans connexion réelle</p>' });
      } else await route.abort();
    });
    const page = await context.newPage(); page.on('pageerror', error => errors.push(error.message));
    try {
      await page.goto(url); await seed(page); await run(page, context, requests);
      assert.deepEqual(errors, []);
      if (!settings.login) assert.deepEqual(requests, [], 'Aucun accès réseau attendu');
      console.log(`OK ${name}`); passed++;
    } finally { await context.close(); }
  }
  try {
    await test('accès vierges par enfant et séjour, sans modifier les anciennes données', async page => {
      assert.equal(await form(page, 'a-sea').count(), 1);
      assert.equal(await form(page, 'b-sea').count(), 1);
      assert.equal(await form(page, 'a-mountain').count(), 1);
      assert.equal(await page.locator('[data-access-login]').count(), 3);
      assert.equal(await page.locator('[data-access-key]').evaluateAll(inputs => inputs.every(input => input.value === '')), true);
      assert.equal(await form(page, 'a-sea').locator('[name="mdpFamSejour"]').getAttribute('type'), 'password');
      const original = await page.evaluate(() => JSON.stringify(db));
      await page.locator('[data-tab="child"]').first().click();
      await page.locator('[data-tab="access"]').first().click();
      assert.equal(await page.evaluate(() => JSON.stringify(db)), original);
      assert.equal(await page.evaluate(() => db.dossiers.every(d => !Object.hasOwn(d, 'access'))), true);
      await page.locator('.access-storage > summary').click();
      assert.match(await page.locator('.access-note').innerText(), /non chiffrées/);
      assert.equal(await page.locator('.contextbar').isVisible(), false);
      await action(page, 'access-associate').click();
      assert.equal(await page.evaluate(() => boardChildId), 'child-empty');
    });

    await test('saisie indépendante, masquage et sauvegarde/restauration des codes', async page => {
      await credentials(page, 'a-sea', 'organisateur-fictif', fakePassword);
      await credentials(page, 'b-sea', 'organisateur-fictif', 'autre-code-fictif');
      assert.equal(await form(page, 'a-mountain').locator('[name="mdpFamSejour"]').inputValue(), '');
      const password = form(page, 'a-sea').locator('[name="mdpFamSejour"]');
      assert.ok(!(await page.locator('body').innerText()).includes(fakePassword));
      await form(page, 'a-sea').locator('[data-action="access-toggle"]').click();
      assert.equal(await password.getAttribute('type'), 'text');
      assert.equal(await password.inputValue(), fakePassword);
      await form(page, 'a-sea').locator('[data-action="access-toggle"]').click();
      assert.equal(await password.getAttribute('type'), 'password');
      const saved = await page.evaluate(() => { save(true); return JSON.stringify(db); });
      await page.reload(); await page.locator('[data-tab="access"]').first().click();
      assert.equal(await password.inputValue(), fakePassword);
      assert.equal(await form(page, 'b-sea').locator('[name="mdpFamSejour"]').inputValue(), 'autre-code-fictif');
      await page.evaluate(() => { db = newDatabase(); save(true); tab = 'child'; render(); });
      await confirm(page, true, () => page.evaluate(raw => restore({ size: raw.length, text: async () => raw }), saved));
      assert.equal(await page.evaluate(() => JSON.stringify(db)), saved);
      await page.locator('[data-tab="access"]').first().click();
      assert.equal(await password.inputValue(), fakePassword);
    });

    await test('effacement annulable des seuls codes sélectionnés', async page => {
      await credentials(page, 'a-sea', 'organisateur-fictif', fakePassword);
      await credentials(page, 'b-sea', 'autre-organisateur-fictif', 'autre-code-fictif');
      const before = await page.evaluate(() => JSON.stringify(db));
      await confirm(page, false, () => form(page, 'a-sea').locator('[data-action="access-clear"]').click());
      assert.equal(await page.evaluate(() => JSON.stringify(db)), before);
      await confirm(page, true, () => form(page, 'a-sea').locator('[data-action="access-clear"]').click());
      const expected = JSON.parse(before); delete expected.dossiers.find(d => d.id === 'a-sea').access;
      assert.deepEqual(await page.evaluate(() => db), expected);
      assert.equal(await form(page, 'a-sea').locator('[name="mdpFamSejour"]').inputValue(), '');
      assert.equal(await form(page, 'b-sea').locator('[name="mdpFamSejour"]').inputValue(), 'autre-code-fictif');
    });

    await test('connexion POST du bon carnet, sans mot de passe dans l’URL ni accès à la fenêtre d’origine', async (page, context, requests) => {
      await credentials(page, 'a-sea', 'premier-organisateur-fictif', 'premier-code-fictif');
      await credentials(page, 'b-sea', ' organisateur-fictif ', fakePassword);
      const popupEvent = context.waitForEvent('page');
      await form(page, 'b-sea').getByRole('button', { name: 'Se connecter', exact: true }).click();
      const popup = await popupEvent; await popup.waitForURL(login);
      await popup.waitForLoadState('domcontentloaded');
      assert.equal(popup.url(), login); assert.equal(await popup.evaluate(() => window.opener === null), true);
      assert.equal(requests.length, 1); assert.equal(requests[0].method, 'POST');
      const body = new URLSearchParams(requests[0].body);
      assert.deepEqual([...body.keys()].sort(), ['mdpFamSejour', 'orga']);
      assert.equal(body.get('orga'), 'organisateur-fictif'); assert.equal(body.get('mdpFamSejour'), fakePassword);
      assert.equal(await page.evaluate(() => db.dossiers.find(d => d.id === 'b-sea').access.organizer), 'organisateur-fictif');
      assert.equal(await page.evaluate(() => tab), 'access');
    }, { login: true });

    await test('codes manquants : aucune ouverture ni requête et nouveau départ sans reprise des codes', async (page, context) => {
      await form(page, 'a-sea').getByRole('button', { name: 'Se connecter', exact: true }).click();
      assert.equal(context.pages().length, 1);
      assert.equal(await form(page, 'a-sea').evaluate(element => element.checkValidity()), false);
      await credentials(page, 'a-sea', 'organisateur-fictif', fakePassword);
      assert.equal(await page.evaluate(() => Object.hasOwn(associate(db, 'child-a', 'forest'), 'access')), false);
    });

    await test('raccourci du carnet et navigation vers le PDF conservés', async page => {
      await page.locator('[data-tab="stay"]').first().click();
      await page.locator('[data-board-child="child-b"]').click();
      await page.locator('[data-board-stay="sea"]').click();
      await action(page, 'open-access').click();
      assert.equal(await page.evaluate(() => document.activeElement.dataset.accessId), 'b-sea');
      assert.equal(await page.evaluate(() => db.currentDossierId), 'a-sea');
      await page.locator('[data-tab="signature"]').first().click();
      await page.locator('.footer-nav button').last().click();
      assert.equal(await page.evaluate(() => tab), 'pages');
    });

    await test('rattachement à une autre colo : effacement des anciens codes seulement après confirmation', async page => {
      await credentials(page, 'a-sea', 'organisateur-fictif', fakePassword);
      await credentials(page, 'b-sea', 'autre-organisateur-fictif', 'autre-code-fictif');
      await page.locator('[data-tab="stay"]').first().click();
      const signing = page.locator('details.stay-editor').filter({ hasText: 'Lieu et date de signature du carnet ouvert' });
      await signing.locator(':scope > summary').click();
      await signing.locator('details > summary').click();
      await page.locator('#relink-stay').selectOption('forest');
      const before = await page.evaluate(() => JSON.stringify(db));
      await confirm(page, false, () => action(page, 'relink-carnet').click());
      assert.equal(await page.evaluate(() => JSON.stringify(db)), before);
      await confirm(page, true, () => action(page, 'relink-carnet').click());
      assert.deepEqual(await page.evaluate(() => { const d = db.dossiers.find(d => d.id === 'a-sea'); return { stay: d.stayId, codes: Object.hasOwn(d, 'access') }; }), { stay: 'forest', codes: false });
      assert.equal(await page.evaluate(() => db.dossiers.find(d => d.id === 'b-sea').access.password), 'autre-code-fictif');
    });

    await test('mail multi-enfants reconnu, aperçu sans écriture puis sauvegarde des seuls codes', async page => {
      const raw = mail() + '\n\n' + mail('Noé', 'Colo mer', 'autre-code-fictif&+');
      const before = await page.evaluate(() => JSON.stringify(db));
      await pasteMail(page, raw);
      const dialog = page.locator('#access-mail-dialog');
      await dialog.locator('.mail-entry').nth(1).waitFor();
      assert.equal(await dialog.locator('[data-mail-target="0"]').inputValue(), 'a-sea');
      assert.equal(await dialog.locator('[data-mail-target="1"]').inputValue(), 'b-sea');
      assert.equal(await dialog.locator('#access-mail-password-0').inputValue(), fakePassword);
      assert.equal(await dialog.locator('#access-mail-password-0').getAttribute('type'), 'password');
      assert.equal(await page.evaluate(() => JSON.stringify(db)), before);
      assert.equal(await page.evaluate(() => localStorage.getItem(STORAGE_V2)), before);
      assert.ok(!(await dialog.innerText()).includes(fakePassword));
      if (process.env.TEST_SCREENSHOT_DIR) await page.screenshot({ path: path.join(process.env.TEST_SCREENSHOT_DIR, 'mail-import-desktop.png') });
      await action(page, 'access-import-mail').click();
      assert.equal(await dialog.isVisible(), false);
      assert.equal(await dialog.innerHTML(), '');
      assert.equal(await page.evaluate(() => accessMailDraft), null);
      const expected = JSON.parse(before);
      expected.dossiers.find(d => d.id === 'a-sea').access = { organizer: 'organisateur-fictif', password: fakePassword };
      expected.dossiers.find(d => d.id === 'b-sea').access = { organizer: 'organisateur-fictif', password: 'autre-code-fictif&+' };
      assert.deepEqual(await page.evaluate(() => db), expected);
      assert.equal(await page.evaluate(() => localStorage.getItem(STORAGE_V2)), JSON.stringify(expected));
      assert.ok(!(await page.evaluate(() => localStorage.getItem(STORAGE_V2))).includes('Fin du message fictif'));
      await page.reload(); await page.locator('[data-tab="access"]').first().click();
      assert.equal(await form(page, 'b-sea').locator('[name="mdpFamSejour"]').inputValue(), 'autre-code-fictif&+');
    });

    await test('presse-papiers refusé : collage manuel, nouveau texte invalidant l’aperçu et annulation sans trace', async page => {
      const before = await page.evaluate(() => JSON.stringify(db));
      await pasteMail(page, mail(), false);
      assert.match(await page.locator('#access-mail-hint').innerText(), /Analyser le mail/);
      assert.equal(await action(page, 'access-import-mail').isDisabled(), true);
      await action(page, 'access-analyze-mail').click();
      assert.equal(await page.locator('[data-mail-target="0"]').inputValue(), 'a-sea');
      await page.locator('#access-mail-source > summary').click();
      await page.locator('#access-mail-text').fill(mail('Noé'));
      assert.equal(await action(page, 'access-import-mail').isDisabled(), true);
      assert.equal(await page.locator('.mail-entry').count(), 0);
      await action(page, 'access-analyze-mail').click();
      assert.equal(await page.locator('[data-mail-target="0"]').inputValue(), 'b-sea');
      await page.keyboard.press('Escape');
      assert.equal(await page.locator('#access-mail-dialog').isVisible(), false);
      assert.equal(await page.evaluate(() => accessMailDraft), null);
      assert.equal(await page.locator('#access-mail-text').count(), 0);
      assert.equal(await page.evaluate(() => JSON.stringify(db)), before);
      assert.equal(await page.evaluate(() => localStorage.getItem(STORAGE_V2)), before);
    });

    await test('séjour homonyme une autre année : aucun choix deviné, sélection du départ avec ses dates', async page => {
      await page.evaluate(() => {
        db.stays.push({ id: 'sea-next-year', centre: 'Colo mer', start: '2028-07-10', end: '2028-07-24' });
        associate(db, 'child-a', 'sea-next-year').id = 'a-sea-next-year'; save(true); render();
      });
      await pasteMail(page, mail());
      const target = page.locator('[data-mail-target="0"]');
      await target.waitFor();
      assert.equal(await target.inputValue(), '');
      assert.equal(await action(page, 'access-import-mail').isDisabled(), true);
      assert.match(await page.locator('[data-mail-match="0"]').innerText(), /Plusieurs départs/);
      await target.selectOption('a-sea-next-year');
      assert.match(await target.locator('option:checked').innerText(), /2028/);
      assert.match(await page.locator('[data-mail-caption="0"]').innerText(), /10\/07\/2028.*24\/07\/2028/);
      await action(page, 'access-import-mail').click();
      assert.equal(await page.evaluate(() => db.dossiers.find(d => d.id === 'a-sea-next-year').access.password), fakePassword);
      assert.equal(await page.evaluate(() => Object.hasOwn(db.dossiers.find(d => d.id === 'a-sea'), 'access')), false);
    });

    await test('mail non reconnu et bloc incomplet : choix explicite ou correction nécessaires', async page => {
      const before = await page.evaluate(() => JSON.stringify(db));
      await pasteMail(page, mail('Prénom inconnu'));
      const target = page.locator('[data-mail-target="0"]');
      await target.waitFor();
      assert.equal(await target.inputValue(), '');
      assert.equal(await action(page, 'access-import-mail').isDisabled(), true);
      await target.selectOption('a-mountain');
      assert.match(await page.locator('[data-mail-match="0"]').innerText(), /choisi manuellement/);
      assert.equal(await action(page, 'access-import-mail').isDisabled(), false);
      await action(page, 'access-cancel-mail').click();
      await pasteMail(page, 'Prénom : Camille\nNom : Exemple\nSéjour : Colo mer\nOrganisateur : fictif\nPrénom : Noé\nNom : Exemple\nSéjour : Colo mer\nMot de passe : code-fictif');
      await page.locator('.mail-entry').nth(1).waitFor();
      assert.equal(await action(page, 'access-import-mail').isDisabled(), true);
      assert.equal(await page.locator('[data-mail-include="0"]').isDisabled(), true);
      assert.equal(await page.locator('[data-mail-include="1"]').isDisabled(), true);
      assert.match(await page.locator('[data-mail-match="0"]').innerText(), /manquant/);
      await action(page, 'access-cancel-mail').click();
      await pasteMail(page, 'Aucun code dans ce texte fictif.');
      await page.locator('#access-mail-error').waitFor({ state: 'visible' });
      assert.match(await page.locator('#access-mail-error').innerText(), /Aucun accès reconnu/);
      assert.equal(await page.evaluate(() => JSON.stringify(db)), before);
    });

    await test('doublons visant le même carnet bloqués, un accès peut être décoché', async page => {
      await pasteMail(page, mail() + '\n\n' + mail('Camille', 'Colo mer', 'deuxième-code-fictif'));
      await page.locator('.mail-entry').nth(1).waitFor();
      assert.equal(await action(page, 'access-import-mail').isDisabled(), true);
      assert.match(await page.locator('#access-mail-selection-status').innerText(), /même carnet/);
      await page.locator('[data-mail-include="1"]').uncheck();
      assert.equal(await action(page, 'access-import-mail').isDisabled(), false);
      await action(page, 'access-import-mail').click();
      assert.equal(await form(page, 'a-sea').locator('[name="mdpFamSejour"]').inputValue(), fakePassword);
      assert.equal(await page.evaluate(() => db.dossiers.filter(d => d.access).length), 1);
    });

    await test('remplacement des anciens codes confirmé avec les bons noms et annulation sans changement', async page => {
      await credentials(page, 'a-sea', 'ancien-organisateur-fictif', 'ancien-code-fictif');
      await credentials(page, 'b-sea', 'à-conserver-fictif', 'autre-code-à-conserver-fictif');
      await page.evaluate(() => save(true));
      const before = await page.evaluate(() => JSON.stringify(db));
      await pasteMail(page, mail());
      await page.locator('[data-mail-replace="0"]').waitFor({ state: 'visible' });
      const message = await confirm(page, false, () => action(page, 'access-import-mail').click());
      assert.match(message, /Camille Exemple/); assert.match(message, /Colo mer/);
      assert.ok(!message.includes(fakePassword));
      assert.equal(await page.evaluate(() => JSON.stringify(db)), before);
      assert.equal(await page.locator('#access-mail-dialog').isVisible(), true);
      await confirm(page, true, () => action(page, 'access-import-mail').click());
      const expected = JSON.parse(before);
      expected.dossiers.find(d => d.id === 'a-sea').access = { organizer: 'organisateur-fictif', password: fakePassword };
      assert.deepEqual(await page.evaluate(() => db), expected);
    });

    await test('annulation pendant la lecture du presse-papiers : aucune réapparition du mail', async page => {
      await page.evaluate(() => {
        Object.defineProperty(navigator, 'clipboard', {
          configurable: true, value: { readText: () => new Promise(resolve => { window.finishFakeClipboard = resolve; }) }
        });
      });
      await action(page, 'access-paste-mail').click();
      await action(page, 'access-cancel-mail').click();
      await page.evaluate(text => window.finishFakeClipboard(text), mail());
      assert.equal(await page.locator('#access-mail-dialog').isVisible(), false);
      assert.equal(await page.locator('#access-mail-text').count(), 0);
      assert.equal(await page.evaluate(() => accessMailDraft), null);
    });

    await test('aperçu du mail utilisable sur téléphone, sans débordement ni mots de passe visibles', async page => {
      await pasteMail(page, mail() + '\n\n' + mail('Noé'));
      await page.locator('.mail-entry').nth(1).waitFor();
      for (const width of [390, 320]) {
        await page.setViewportSize({ width, height: 844 });
        const size = await page.locator('#access-mail-dialog').evaluate(dialog => ({
          width: dialog.clientWidth, scroll: dialog.scrollWidth,
          pageWidth: innerWidth, pageScroll: document.documentElement.scrollWidth
        }));
        assert.ok(size.scroll <= size.width, 'La fenêtre doit rester à la largeur du téléphone');
        assert.ok(size.pageScroll <= size.pageWidth);
        assert.equal(await action(page, 'access-import-mail').isEnabled(), true);
        const button = await action(page, 'access-import-mail').boundingBox();
        assert.ok(button.y > 0 && button.y + button.height <= 844, 'La validation doit rester entièrement visible');
        const cancel = await action(page, 'access-cancel-mail').boundingBox();
        assert.ok(cancel.y > 0 && cancel.y + cancel.height <= 844, 'L’annulation doit rester entièrement visible');
        assert.match(await page.locator('[data-mail-caption="0"]').innerText(), /10\/07\/2027.*24\/07\/2027/);
        assert.ok(!(await page.locator('#access-mail-dialog').innerText()).includes(fakePassword));
        if (width === 390 && process.env.TEST_SCREENSHOT_DIR) await page.screenshot({ path: path.join(process.env.TEST_SCREENSHOT_DIR, 'mail-import-mobile.png') });
      }
    }, { viewport: { width: 390, height: 844 } });

    await test('champs et connexion utilisables sans débordement sur téléphone', async page => {
      await credentials(page, 'b-sea', 'organisateur-fictif', fakePassword);
      for (const width of [390, 320]) {
        await page.setViewportSize({ width, height: 844 });
        const size = await page.evaluate(() => ({ width: innerWidth, scroll: document.documentElement.scrollWidth }));
        assert.ok(size.scroll <= size.width);
        assert.equal(await form(page, 'b-sea').getByRole('button', { name: 'Se connecter', exact: true }).isVisible(), true);
      }
    }, { viewport: { width: 390, height: 844 } });
    console.log(`${passed} groupes de tests accès réussis (connexion simulée, aucun envoi réel).`);
  } finally { await browser.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
