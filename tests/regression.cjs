'use strict';

// Tests hors connexion : node tests/regression.cjs
// Le HTML et les sauvegardes sont uniquement lus ; aucun navigateur personnel n'est ouvert.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { webcrypto } = require('node:crypto');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'Mon-carnet-colo.html'), 'utf8');
const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map(match => match[1]);
const storage = new Map(), events = new Map(), elements = new Map();
let confirmationCount = 0, confirmationAnswer = true, confirmationMessage = '';
const context = vm.createContext({
  console, crypto: webcrypto, atob, btoa, Blob, URL, TextEncoder, TextDecoder,
  setTimeout, clearTimeout, setInterval: () => 0,
  confirm: message => { confirmationCount++; confirmationMessage = message; return confirmationAnswer; },
  localStorage: {
    getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, String(value))
  },
  window: { addEventListener: (name, handler) => {
    if (!events.has(name)) events.set(name, []);
    events.get(name).push(handler);
  } },
  document: {
    addEventListener: () => {},
    querySelector: selector => {
      if (!elements.has(selector)) elements.set(selector, { textContent: '', value: '', hidden: true, focus() {} });
      return elements.get(selector);
    },
    querySelectorAll: () => []
  }
});

for (const [index, script] of scripts.entries()) {
  // Charger le vrai code sans le démarrage de l'interface ni son accès au stockage.
  const source = script.replace('load();render();if(!saveBlocked)save(true);', '');
  new vm.Script(source, { filename: `application-script-${index}.js` }).runInContext(context);
}
vm.runInContext('render=()=>{};toast=()=>{};', context);
const app = vm.runInContext(`({
  newDatabase, associate, resolveCarnet, makeDossier, migrateV1,
  validateDatabase, parseBackup, valuesFor, createPDF, restore, deleteChild,
  setCarnetAccess, validateCarnetAccess, clearAccess,
  parseAccessMail, matchAccessMail, prepareAccessMail, applyAccessMail,
  validateVaccinationReference, setChildVaccination, vaccinationFor, vaccinationIncluded, selectedPageCount, loadVaccinationPDF, inspectVaccinationFile, vaccinationDigest,
  fields: ASSETS.pages.flatMap(p=>p.fields), storageKey: STORAGE_V2,
  setDatabase: value=>{db=value;saveBlocked=false;}, getDatabase: ()=>db,
  setDraft: value=>{stayDraft=value;},
  boardChild: ()=>boardChildId,
  inspectPDF: async bytes=>{const pdf=await PDFLib.PDFDocument.load(bytes);return {pages:pdf.getPageCount(),fields:pdf.getForm().getFields().length,sizes:pdf.getPages().map(p=>({...p.getSize(),rotation:p.getRotation().angle})),lastAnnotations:(pdf.getPages().at(-1).node.Annots()?.asArray()||[]).length,lastWidgets:(pdf.getPages().at(-1).node.Annots()?.asArray()||[]).filter(ref=>pdf.context.lookup(ref)?.get?.(PDFLib.PDFName.of('Subtype'))?.toString()==='/Widget').length};},
  vaccinationFixture: async()=>{const pdf=await PDFLib.PDFDocument.create(),font=await pdf.embedFont(PDFLib.StandardFonts.Helvetica);const a=pdf.addPage([595,842]),b=pdf.addPage([842,595]);a.drawText('Vaccination fictive - Camille Exemple',{x:40,y:780,font,size:18});b.drawText('Copie fictive - seconde page',{x:40,y:540,font,size:18});b.setRotation(PDFLib.degrees(90));const field=pdf.getForm().createTextField('note-vaccination-fictive');field.setText('Texte fictif conserve');field.addToPage(b,{x:40,y:400,width:300,height:30,font});pdf.getForm().updateFieldAppearances(font);return pdf.save();}
})`, context);

function fixture() {
  const database = app.newDatabase(), child = database.children[0];
  child.person = { first: 'Camille', last: 'Exemple', p1Email: 'parent@example.test', p1Phone: '0123456789' };
  child.health = { doctorPhone: '0123456789' };
  const stay = { id: 'stay-test', centre: 'Colo de test', start: '2027-07-10', end: '2027-07-24' };
  database.stays.push(stay);
  const carnet = app.associate(database, child.id, stay.id);
  database.currentDossierId = carnet.id;
  database.currentStayId = stay.id;
  return database;
}

function legacyFixture() {
  const database = fixture(), child = database.children[0];
  const carnet = app.makeDossier(child, null, '');
  Object.assign(carnet.stay, database.stays[0]);
  carnet.pack.base0 = 2;
  carnet.raw['Nom Enfant'] = 'Correction conservée';
  return { version: 1, children: database.children, dossiers: [carnet], signatures: [], currentChildId: child.id, currentDossierId: carnet.id };
}

function deletionFixture() {
  const database = fixture(), target = database.children[0];
  const image = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jwioAAAAASUVORK5CYII=';
  database.media = ['shared-source', 'target-photo', 'other-photo', 'library-signature', 'shared-snapshot', 'target-snapshot']
    .map(id => ({ id, mime: 'image/png', data: image, width: 1, height: 1 }));
  const photo = mediaId => ({ sourceMediaId: 'shared-source', mediaId, crop: { x: 50, y: 50, zoom: 1 } });
  target.photo = photo('target-photo');
  database.children.push({ id: 'child-other', person: { first: 'Noé', last: 'Exemple' }, health: { observations: 'À conserver' }, photo: photo('other-photo') });
  database.stays.push({ id: 'stay-second', centre: 'Colo montagne', start: '2027-08-01', end: '2027-08-08' },
    { id: 'stay-unlinked', centre: 'Colo sans enfant', start: '', end: '' });
  database.signatures.push({ id: 'signature-library', name: 'Signature disponible', mediaId: 'library-signature' });
  const first = database.dossiers[0];
  first.photoMediaId = 'target-photo';
  first.signature.primary = { libraryId: 'signature-library', name: 'Signature disponible', mediaId: 'library-signature' };
  first.signature.secondary = { name: 'Image partagée', mediaId: 'shared-snapshot' };
  app.setCarnetAccess(database, first.id, { organizer: 'organisateur-test', password: 'code-fictif-enfant-a' });
  const second = app.associate(database, target.id, 'stay-second');
  second.signature.secondary = { name: 'Image privée du carnet', mediaId: 'target-snapshot' };
  const other = app.associate(database, 'child-other', 'stay-test');
  other.raw['Nom Enfant'] = 'Correction à conserver';
  other.signature.primary = { name: 'Image partagée', mediaId: 'shared-snapshot' };
  app.setCarnetAccess(database, other.id, { organizer: 'organisateur-test', password: 'code-fictif-enfant-b' });
  app.validateDatabase(database);
  return database;
}

async function main() {
  let passed = 0;
  async function test(name, run) {
    await run();
    passed++;
    console.log(`OK ${name}`);
  }

  await test('sauvegardes v2 existantes acceptées et inchangées', () => {
    for (const name of fs.readdirSync(root).filter(name => /^sauvegarde-.*\.json$/i.test(name))) {
      const filename = path.join(root, name), raw = fs.readFileSync(filename, 'utf8');
      const database = app.validateDatabase(app.parseBackup(raw));
      for (const carnet of database.dossiers) app.valuesFor(app.resolveCarnet(database, carnet));
      assert.equal(JSON.stringify(database), JSON.stringify(JSON.parse(raw)));
      assert.equal(fs.readFileSync(filename, 'utf8'), raw);
    }
  });

  await test('migration v1 et aller-retour v2 sans perte des corrections', () => {
    const database = app.migrateV1(legacyFixture());
    assert.equal(database.version, 2);
    assert.equal(database.dossiers[0].pack.base0, 2);
    assert.equal(database.dossiers[0].raw['Nom Enfant'], 'Correction conservée');
    assert.ok(database.dossiers[0].pages.includes(1));
    const roundTrip = app.validateDatabase(app.parseBackup(JSON.stringify(database)));
    assert.equal(JSON.stringify(roundTrip), JSON.stringify(database));
    app.valuesFor(app.resolveCarnet(roundTrip, roundTrip.dossiers[0]));
  });

  await test('objets partiels et quantités/corrections numériques conservés', () => {
    const database = fixture(), carnet = database.dossiers[0];
    database.children[0].person = {};
    database.children[0].health = {};
    carnet.person = {}; carnet.health = {}; carnet.signing = {}; carnet.auth = {};
    carnet.pack = { base0: 2, extra0: '3', other: '' };
    carnet.raw['Nom Enfant'] = 123;
    const checkbox = app.fields.find(field => field.type === '/Btn').name;
    carnet.raw[checkbox] = true;
    app.validateDatabase(database);
    assert.equal(app.valuesFor(app.resolveCarnet(database, carnet))['Nom Enfant'], 123);
  });

  await test('codes propres au carnet, sans reprise automatique au départ suivant', () => {
    const database = deletionFixture(), first = database.dossiers[0], other = database.dossiers.find(d => d.childId === 'child-other');
    const otherCodes = JSON.stringify(other.access);
    app.setCarnetAccess(database, first.id, { password: 'nouveau-code-fictif&+@' });
    assert.equal(first.access.organizer, 'organisateur-test');
    assert.equal(first.access.password, 'nouveau-code-fictif&+@');
    assert.equal(JSON.stringify(other.access), otherCodes);
    const previous = database.dossiers.filter(d => d.childId === first.childId).slice(-1)[0];
    app.setCarnetAccess(database, previous.id, { organizer: 'organisateur-fictif', password: 'dernier-code-fictif' });
    const next = app.associate(database, first.childId, 'stay-unlinked');
    assert.equal(Object.hasOwn(next, 'access'), false);
    assert.throws(() => app.setCarnetAccess(database, 'carnet-inexistant', { password: 'code-fictif' }));
  });

  await test('codes facultatifs compatibles avec les sauvegardes v2 et validation stricte des nouveaux champs', () => {
    const database = fixture(), carnet = database.dossiers[0];
    const original = JSON.stringify(database);
    app.validateDatabase(database);
    assert.equal(JSON.stringify(database), original);
    app.setCarnetAccess(database, carnet.id, { organizer: 'organisateur-fictif' });
    assert.equal(carnet.access.password, '');
    app.setCarnetAccess(database, carnet.id, { password: 'code-fictif' });
    assert.equal(JSON.stringify(app.validateDatabase(app.parseBackup(JSON.stringify(database)))), JSON.stringify(database));
    for (const value of [null, [], 'code', { organizer: 7 }, { password: true }, { url: 'https://example.test/' }]) {
      const invalid = fixture(); invalid.dossiers[0].access = value;
      assert.throws(() => app.validateDatabase(invalid));
      const before = JSON.stringify(database);
      assert.throws(() => app.setCarnetAccess(database, carnet.id, value));
      assert.equal(JSON.stringify(database), before);
    }
    app.setCarnetAccess(database, carnet.id, { organizer: '', password: '' });
    assert.equal(Object.hasOwn(carnet, 'access'), false);
  });

  await test('effacement des codes annulable et limité au carnet choisi', () => {
    const database = deletionFixture(), first = database.dossiers[0];
    app.setDatabase(database); app.setDraft(null);
    const before = JSON.stringify(database);
    confirmationAnswer = false;
    app.clearAccess(first.id);
    assert.equal(JSON.stringify(database), before);
    confirmationAnswer = true;
    const expected = JSON.parse(before); delete expected.dossiers[0].access;
    app.clearAccess(first.id);
    assert.equal(JSON.stringify(database), JSON.stringify(expected));
    assert.equal(storage.get(app.storageKey), JSON.stringify(database));
  });

  await test('lecture de plusieurs accès, labels sur plusieurs lignes et mots de passe préservés', () => {
    const password = 'code-fictif&+@/#%\'"é<>&amp;<b>';
    const entries = app.parseAccessMail([
      'Bonjour, voici les accès reçus.',
      '**Prénom :** CAMILLE  **Nom :** EXEMPLE',
      '**Séjour :** Colo de test',
      '**Identifiant de connexion (organisateur) :** organisateur-fictif',
      'Mot de passe :', password,
      '', 'Prénom : Noé', 'Nom : Exemple', 'Séjour : Colo montagne',
      'Organisateur : autre-organisateur-fictif', 'Mot de passe : autre-code-fictif',
      'Consultez les photos sur le site.'
    ].join('\r\n'));
    assert.equal(entries.length, 2);
    assert.deepEqual(JSON.parse(JSON.stringify(entries[0])), {
      first: 'CAMILLE', last: 'EXEMPLE', stay: 'Colo de test',
      organizer: 'organisateur-fictif', password
    });
    assert.equal(entries[1].first, 'Noé');
    assert.equal(entries[1].password, 'autre-code-fictif');
    const quoted = app.parseAccessMail('> Prénom : Camille\n> Nom :&#xA0;&#x45;xemple\n> Séjour : Colo de test\n> Organisateur : fictif\n> Mot de passe : code-fictif');
    assert.equal(quoted[0].last, 'Exemple');
    assert.equal(quoted[0].password, 'code-fictif');
    const encoded = app.parseAccessMail('**Prénom :** CAMILLE  **Nom :&#xA0;**&#x45;XEMPLE\n**Séjour :** COLO DE TEST\n**Identifiant de connexion (organisateur) :** fictif\n**Mot de passe :** code-fictif');
    assert.equal(encoded[0].last, 'EXEMPLE');
    const leadingSymbol = app.parseAccessMail('Prénom : Camille\nNom : Exemple\nSéjour : Colo de test\nOrganisateur : fictif\nMot de passe :\n>code-fictif');
    assert.equal(leadingSymbol[0].password, '>code-fictif');
    const quotedSymbol = app.parseAccessMail('> Prénom : Camille\n> Nom : Exemple\n> Séjour : Colo de test\n> Organisateur : fictif\n> Mot de passe :\n> >code-fictif');
    assert.equal(quotedSymbol[0].password, '>code-fictif');
  });

  await test('lecture du HTML et des entités sans DOM, sans inclure scripts ou texte de pied de mail', () => {
    const entries = app.parseAccessMail('<div><strong>Pr&eacute;nom :</strong>&nbsp;Camille<br>Nom : Exemple<br>S&eacute;jour : Colo de test<br>Identifiant de connexion (organisateur) : fictif<br>Mot de passe : code-fictif&amp;+&lt;&gt;<script>contenu à ignorer</script></div><p>Fin du mail.</p>');
    assert.equal(entries.length, 1);
    assert.equal(entries[0].password, 'code-fictif&+<>');
    assert.equal(entries[0].first, 'Camille');
    assert.equal(entries[0].stay, 'Colo de test');
    assert.equal(app.parseAccessMail('Bonjour, aucune information de connexion.').length, 0);
    assert.throws(() => app.parseAccessMail('x'.repeat(100001)));
  });

  await test('reconnaissance prudente des noms, accents, séjours et dates de départ', () => {
    const database = deletionFixture(), first = database.dossiers[0];
    const entry = { first: 'CÀMILLE', last: 'exemple', stay: 'COLO DE TEST' };
    assert.deepEqual(Array.from(app.matchAccessMail(database, entry)), [first.id]);
    assert.equal(app.matchAccessMail(database, { ...entry, last: '' }).length, 0);
    assert.equal(app.matchAccessMail(database, { ...entry, first: 'Autre' }).length, 0);
    assert.equal(app.matchAccessMail(database, { ...entry, stay: 'test' }).length, 0);
    first.person.first = 'Autre prénom ancien';
    assert.equal(app.matchAccessMail(database, { ...entry, first: first.person.first }).length, 0, 'Une ancienne copie ne remplace pas l’identité habituelle complète');
    database.stays.push({ id: 'same-place', centre: 'Colo de test', start: '2028-07-10', end: '2028-07-24' });
    const next = app.associate(database, first.childId, 'same-place');
    assert.equal(app.matchAccessMail(database, entry).length, 2, 'Aucune année ne doit être devinée');
    assert.deepEqual(Array.from(app.matchAccessMail(database, { ...entry, start: '10/07/2028', end: '2028-07-24' })), [next.id]);
    assert.equal(app.matchAccessMail(database, { ...entry, start: '31/02/2028' }).length, 0);
    const parsed = app.parseAccessMail('Prénom : Camille\nNom : Exemple\nSéjour : Colo de test du 10/07/2028 au 24/07/2028\nOrganisateur : fictif\nMot de passe : code-fictif')[0];
    assert.deepEqual(Array.from(app.matchAccessMail(database, parsed)), [next.id]);
    database.children.push({ id: 'homonym', person: { first: 'Camille', last: 'Exemple' }, health: {}, photo: null });
    app.associate(database, 'homonym', 'stay-test');
    assert.equal(app.matchAccessMail(database, { ...entry, start: '10/07/2027' }).length, 2);
  });

  await test('bloc incomplet et changement d’enfant : aucun mélange de mots de passe', () => {
    const entries = app.parseAccessMail('Prénom : Camille\nNom : Exemple\nSéjour : Colo de test\nOrganisateur : premier-fictif\nPrénom : Noé\nNom : Exemple\nSéjour : Colo de test\nMot de passe : deuxième-code-fictif');
    assert.equal(entries.length, 2);
    assert.equal(entries[0].password, undefined);
    assert.equal(entries[1].organizer, undefined);
    const database = fixture(), before = JSON.stringify(database);
    assert.throws(() => app.applyAccessMail(database, [{ enabled: true, targetId: database.dossiers[0].id, entry: entries[0] }]));
    assert.equal(JSON.stringify(database), before);
  });

  await test('importation préparée sans modification, limitée aux codes et atomique en cas d’erreur', () => {
    const database = deletionFixture(), first = database.dossiers[0], other = database.dossiers.find(d => d.childId === 'child-other');
    const entry = { first: 'Camille', last: 'Exemple', stay: 'Colo de test', organizer: 'nouvel-organisateur-fictif', password: 'nouveau-code-fictif&+' };
    const rows = [{ enabled: true, targetId: first.id, entry }];
    const before = JSON.stringify(database), plan = app.prepareAccessMail(database, rows);
    assert.equal(JSON.stringify(database), before, 'La préparation ne doit rien écrire');
    assert.equal(plan[0].replace, true);
    for (const invalid of [
      { enabled: true, targetId: 'inexistant', entry },
      { enabled: true, targetId: other.id, entry: { organizer: 'fictif', password: '' } },
      { enabled: true, targetId: first.id, entry: { organizer: 'fictif', password: 'différent-fictif' } }
    ]) {
      assert.throws(() => app.applyAccessMail(database, [...rows, invalid]));
      assert.equal(JSON.stringify(database), before, 'Aucune importation partielle');
    }
    app.applyAccessMail(database, [...rows, { enabled: false, targetId: '', entry: {} }]);
    const expected = JSON.parse(before); expected.dossiers[0].access = { organizer: entry.organizer, password: entry.password };
    assert.equal(JSON.stringify(database), JSON.stringify(expected));
    assert.equal(JSON.stringify(app.validateDatabase(app.parseBackup(JSON.stringify(database)))), JSON.stringify(database));
    assert.ok(!JSON.stringify(database).includes('"entry"'));
  });

  await test('codes de connexion absents des champs du carnet PDF', () => {
    const database = fixture(), carnet = database.dossiers[0];
    const before = JSON.stringify(app.valuesFor(app.resolveCarnet(database, carnet)));
    app.setCarnetAccess(database, carnet.id, { organizer: 'organisation-fictive', password: 'code-fictif-confidentiel' });
    const after = JSON.stringify(app.valuesFor(app.resolveCarnet(database, carnet)));
    assert.equal(after, before);
    assert.ok(!after.includes(carnet.access.password));
  });

  await test('vaccination facultative : références seules dans la sauvegarde, compatibles avec les anciennes bases', () => {
    const database = fixture(), c = database.children[0], original = JSON.stringify(database);
    app.validateDatabase(database);
    assert.equal(JSON.stringify(database), original);
    const ref = { path: 'vaccinations/Camille.pdf', digest: 'a'.repeat(64), pages: 2, size: 4200 };
    database.vaccinationFolder = 'Dossier de test';
    app.setChildVaccination(database, c.id, ref);
    const saved = JSON.stringify(database), restored = app.validateDatabase(app.parseBackup(saved));
    assert.equal(JSON.stringify(restored), saved);
    assert.equal(Object.hasOwn(c.vaccination, 'data'), false);
    assert.deepEqual(JSON.parse(JSON.stringify(c.vaccination)), ref);
    assert.equal(database.version, 2);
  });

  await test('références de vaccination invalides et chemins sortant du dossier refusés sans mutation', () => {
    const database = fixture(), c = database.children[0], original = JSON.stringify(database);
    const good = { path: 'Camille.pdf', digest: 'a'.repeat(64), pages: 2, size: 4200 };
    for (const ref of [null, [], 'document.pdf', { ...good, path: '../Camille.pdf' }, { ...good, path: '/Camille.pdf' }, { ...good, path: 'x/../Camille.pdf' },
      { ...good, path: 'C:\\Camille.pdf' }, { ...good, path: 'https://example.test/Camille.pdf' }, { ...good, digest: 'incorrect' },
      { ...good, pages: '2' }, { ...good, pages: 0 }, { ...good, pages: 101 }, { ...good, size: 0 }, { ...good, data: 'contenu à ne pas stocker' }]) {
      assert.throws(() => app.setChildVaccination(database, c.id, ref));
      assert.equal(JSON.stringify(database), original);
      const invalid = fixture(); invalid.children[0].vaccination = ref;
      assert.throws(() => app.validateDatabase(invalid));
    }
    for (const includeVaccination of ['oui', 1, null]) {
      const invalid = fixture(); invalid.dossiers[0].includeVaccination = includeVaccination;
      assert.throws(() => app.validateDatabase(invalid));
    }
    const invalid = fixture(); invalid.vaccinationFolder = { path: 'dossier' };
    assert.throws(() => app.validateDatabase(invalid));
  });

  await test('un PDF propre à chaque enfant, partagé par ses seuls séjours et sélectionnable par carnet', () => {
    const database = deletionFixture(), first = database.dossiers[0], second = database.dossiers[1], other = database.dossiers.find(d => d.childId === 'child-other');
    const reference = { path: 'Camille.pdf', digest: 'b'.repeat(64), pages: 2, size: 2000 };
    app.setChildVaccination(database, first.childId, reference);
    assert.equal(app.vaccinationFor(database, first).path, reference.path);
    assert.equal(app.vaccinationFor(database, second).path, reference.path);
    assert.equal(app.vaccinationFor(database, other), null);
    assert.equal(app.selectedPageCount(database, first), first.pages.length + 2);
    first.includeVaccination = false;
    assert.equal(app.vaccinationIncluded(database, first), false);
    assert.equal(app.vaccinationIncluded(database, second), true);
    assert.equal(app.selectedPageCount(database, first), first.pages.length);
    const before = JSON.stringify(database);
    assert.throws(() => app.setChildVaccination(database, other.childId, reference));
    assert.equal(JSON.stringify(database), before);
    app.setChildVaccination(database, other.childId, { ...reference, path: 'Noe.pdf' });
    assert.equal(app.vaccinationFor(database, other).path, 'Noe.pdf');
  });

  await test('annexe PDF assemblée après les pages choisies, formats et orientation conservés', async () => {
    const database = fixture(), carnet = app.resolveCarnet(database, database.dossiers[0]), source = await app.vaccinationFixture();
    const digest = await app.vaccinationDigest(source);
    const reference = await app.inspectVaccinationFile({ size: source.length, arrayBuffer: async () => source.buffer.slice(source.byteOffset, source.byteOffset + source.byteLength) }, 'Camille.pdf');
    assert.equal(reference.pages, 2); assert.equal(reference.digest, digest);
    const sourceInfo = await app.inspectPDF(source);
    for (const editable of [true, false]) {
      const result = await app.inspectPDF(await app.createPDF(carnet, database.media, { editable, vaccination: source }));
      assert.equal(result.pages, 12);
      assert.equal(result.fields, editable ? 226 : 0, 'Les champs de l’annexe sont imprimés sans polluer ceux du carnet');
      assert.deepEqual(JSON.parse(JSON.stringify(result.sizes.slice(-2))), JSON.parse(JSON.stringify(sourceInfo.sizes)));
      assert.equal(result.lastWidgets, 0); assert.equal(result.lastAnnotations, 0, "Aucune référence morte après impression des champs de l’annexe");
    }
    carnet.pages = [1, 9];
    const subset = await app.inspectPDF(await app.createPDF(carnet, database.media, { vaccination: source }));
    assert.equal(subset.pages, 4);
    assert.equal(await app.vaccinationDigest(source), digest, 'Le document original doit rester inchangé');
  });

  await test('vaccination imprimable seule et annexe invalide bloquant tout export incomplet', async () => {
    const database = fixture(), carnet = app.resolveCarnet(database, database.dossiers[0]), source = await app.vaccinationFixture();
    carnet.pages = [];
    const only = await app.inspectPDF(await app.createPDF(carnet, database.media, { vaccination: source, editable: false }));
    assert.equal(only.pages, 2); assert.equal(only.fields, 0);
    await assert.rejects(() => app.createPDF(carnet, database.media));
    carnet.pages = [1];
    await assert.rejects(() => app.createPDF(carnet, database.media, { vaccination: new Uint8Array([1, 2, 3]) }));
    await assert.rejects(() => app.inspectVaccinationFile({ size: 21 * 1024 * 1024 }, 'Trop-grand.pdf'));
  });

  await test('types incorrects rejetés avant aperçu ou export', () => {
    const mutations = [
      d => { d.children[0].person.p1Email = 12; },
      d => { d.dossiers[0].person.p1Email = 12; },
      d => { d.dossiers[0].person.p1Phone = true; },
      d => { d.dossiers[0].health.doctorPhone = 123; },
      d => { d.dossiers[0].signing.signedDate = 20270710; },
      d => { d.dossiers[0].auth.dataConsent = 'false'; },
      d => { d.dossiers[0].pack.other = false; },
      d => { d.dossiers[0].raw['Nom Enfant'] = true; },
      d => { d.dossiers[0].raw[app.fields.find(f => f.type === '/Btn').name] = 'false'; }
    ];
    for (const mutate of mutations) {
      const database = fixture(); mutate(database);
      assert.throws(() => app.validateDatabase(database));
    }
    const legacy = legacyFixture(); legacy.dossiers[0].person.p1Email = 12;
    assert.throws(() => app.migrateV1(legacy), error => !/is not a function/.test(error.message));
  });

  await test('restauration invalide sans confirmation ni remplacement des données', async () => {
    const original = fixture(); app.setDatabase(original);
    const stored = JSON.stringify(original); storage.set(app.storageKey, stored);
    const invalid = fixture(); invalid.dossiers[0].person.p1Email = 12;
    const raw = JSON.stringify(invalid); confirmationCount = 0;
    await app.restore({ size: raw.length, text: async () => raw });
    assert.equal(confirmationCount, 0);
    assert.equal(app.getDatabase(), original);
    assert.equal(storage.get(app.storageKey), stored);
    assert.ok(elements.get('#error').textContent);
  });

  await test('restauration valide annulable, puis acceptée en v1 et v2', async () => {
    const original = fixture(); app.setDatabase(original);
    storage.set(app.storageKey, JSON.stringify(original));
    const raw = JSON.stringify(fixture()); confirmationAnswer = false;
    await app.restore({ size: raw.length, text: async () => raw });
    assert.equal(app.getDatabase(), original);
    assert.equal(storage.get(app.storageKey), JSON.stringify(original));
    confirmationAnswer = true;
    for (const source of [fixture(), legacyFixture()]) {
      const text = JSON.stringify(source);
      await app.restore({ size: text.length, text: async () => text });
      assert.equal(app.getDatabase().version, 2);
      assert.equal(JSON.stringify(app.getDatabase()), storage.get(app.storageKey));
    }
  });

  await test('suppression enfant annulable avec la liste exacte de ses carnets', () => {
    const database = deletionFixture(), stored = JSON.stringify(database);
    app.setDatabase(database); app.setDraft(null); storage.set(app.storageKey, stored);
    confirmationAnswer = false; confirmationCount = 0;
    app.deleteChild();
    assert.equal(confirmationCount, 1);
    assert.match(confirmationMessage, /Camille Exemple/);
    assert.match(confirmationMessage, /2 carnets seront également supprimés/);
    assert.match(confirmationMessage, /Colo de test.*10\/07\/2027.*24\/07\/2027/);
    assert.match(confirmationMessage, /Colo montagne.*01\/08\/2027.*08\/08\/2027/);
    assert.ok(!confirmationMessage.includes('Colo sans enfant'));
    assert.equal(JSON.stringify(database), stored);
    assert.equal(storage.get(app.storageKey), stored);
    confirmationAnswer = true;
  });

  await test('suppression enfant limitée à sa fiche, ses carnets et ses images inutilisées', () => {
    const database = deletionFixture(), targetId = database.currentChildId;
    const original = JSON.parse(JSON.stringify(database));
    app.setDatabase(database); app.setDraft(null);
    app.deleteChild();
    assert.deepEqual(JSON.parse(JSON.stringify(database.children)), original.children.filter(c => c.id !== targetId));
    assert.deepEqual(JSON.parse(JSON.stringify(database.dossiers)), original.dossiers.filter(d => d.childId !== targetId));
    assert.deepEqual(JSON.parse(JSON.stringify(database.stays)), original.stays);
    assert.deepEqual(JSON.parse(JSON.stringify(database.signatures)), original.signatures);
    assert.deepEqual(database.media.map(m => m.id).sort(), ['library-signature', 'other-photo', 'shared-snapshot', 'shared-source'].sort());
    assert.equal(database.currentChildId, 'child-other');
    assert.equal(app.boardChild(), 'child-other');
    assert.equal(database.currentDossierId, database.dossiers[0].id);
    assert.equal(database.currentStayId, database.dossiers[0].stayId);
    assert.equal(storage.get(app.storageKey), JSON.stringify(database));
    assert.equal(JSON.stringify(app.validateDatabase(app.parseBackup(JSON.stringify(database)))), JSON.stringify(database));
  });

  await test('suppression enfant sans carnet en conservant tous les séjours et carnets existants', () => {
    const database = deletionFixture();
    database.children.push({ id: 'unlinked-child', person: { first: 'Lou' }, health: {}, photo: null });
    database.currentChildId = 'unlinked-child'; database.currentDossierId = '';
    const original = JSON.parse(JSON.stringify(database));
    app.setDatabase(database); app.setDraft(null);
    app.deleteChild();
    assert.match(confirmationMessage, /Aucun carnet n’est associé/);
    assert.deepEqual(JSON.parse(JSON.stringify(database.children)), original.children.filter(c => c.id !== 'unlinked-child'));
    assert.deepEqual(JSON.parse(JSON.stringify(database.dossiers)), original.dossiers);
    assert.deepEqual(JSON.parse(JSON.stringify(database.stays)), original.stays);
    app.validateDatabase(database);
  });

  await test('suppression du dernier enfant avec une fiche vierge compatible et tous les séjours conservés', () => {
    const database = fixture(), targetId = database.currentChildId;
    const stays = JSON.stringify(database.stays);
    app.setDatabase(database); app.setDraft(null);
    app.deleteChild();
    assert.match(confirmationMessage, /fiche enfant vierge sera créée/);
    assert.equal(database.children.length, 1);
    assert.notEqual(database.children[0].id, targetId);
    assert.equal(JSON.stringify(database.children[0].person), '{}');
    assert.equal(JSON.stringify(database.children[0].health), '{}');
    assert.equal(database.children[0].photo, null);
    assert.equal(database.dossiers.length, 0);
    assert.equal(JSON.stringify(database.stays), stays);
    assert.equal(database.currentChildId, database.children[0].id);
    assert.equal(database.currentDossierId, '');
    assert.equal(JSON.stringify(app.validateDatabase(app.parseBackup(storage.get(app.storageKey)))), JSON.stringify(database));
  });

  await test('fermeture/rechargement protégés pour les brouillons nouveaux et existants', () => {
    const database = fixture(); app.setDatabase(database);
    for (const id of ['', database.stays[0].id]) {
      app.setDraft({ id, centre: 'Modification en attente', dirty: true });
      const event = { defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } };
      for (const handler of events.get('beforeunload')) handler(event);
      assert.equal(event.defaultPrevented, true);
      assert.equal(event.returnValue, '');
      assert.equal(JSON.parse(storage.get(app.storageKey)).stays[0].centre, 'Colo de test');
    }
  });

  await test('aucun avertissement sans modification en attente', () => {
    for (const draft of [null, { dirty: false }]) {
      app.setDraft(draft);
      const event = { preventDefault() { assert.fail('Avertissement injustifié'); } };
      for (const handler of events.get('beforeunload')) handler(event);
      assert.equal(event.returnValue, undefined);
    }
  });

  await test('exports PDF modifiable et figé avec les données migrées', async () => {
    const database = app.migrateV1(legacyFixture());
    const carnet = app.resolveCarnet(database, database.dossiers[0]);
    for (const editable of [true, false]) {
      const bytes = await app.createPDF(carnet, database.media, { editable });
      const result = await app.inspectPDF(bytes);
      assert.equal(result.pages, 10);
      assert.equal(result.fields, editable ? 226 : 0);
    }
  });

  console.log(`${passed} groupes de vérifications réussis.`);
}

main().catch(error => { console.error(String(error.stack || error).slice(0, 4000)); process.exitCode = 1; });
