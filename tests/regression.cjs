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
let confirmationCount = 0, confirmationAnswer = true;
const context = vm.createContext({
  console, crypto: webcrypto, atob, btoa, Blob, URL, TextEncoder, TextDecoder,
  setTimeout, clearTimeout, setInterval: () => 0,
  confirm: () => { confirmationCount++; return confirmationAnswer; },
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
      if (!elements.has(selector)) elements.set(selector, { textContent: '', value: '', hidden: true });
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
  validateDatabase, parseBackup, valuesFor, createPDF, restore,
  fields: ASSETS.pages.flatMap(p=>p.fields), storageKey: STORAGE_V2,
  setDatabase: value=>{db=value;saveBlocked=false;}, getDatabase: ()=>db,
  setDraft: value=>{stayDraft=value;},
  inspectPDF: async bytes=>{const pdf=await PDFLib.PDFDocument.load(bytes);return {pages:pdf.getPageCount(),fields:pdf.getForm().getFields().length};}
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
