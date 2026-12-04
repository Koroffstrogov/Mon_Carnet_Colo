'use strict';

// Jeu autonome : aucune sauvegarde ni aucun document personnel n'est lu.
const fixture = {
  date: '2026-10-22T10:00:00.000Z',
  mail: ['Prénom : CAMILLE', 'Nom : EXEMPLE', 'Séjour : Colo mer',
    'Identifiant de connexion (organisateur) : demo-colo', 'Mot de passe : Code-FICTIF-Camille', '',
    'Prénom : NOE', 'Nom : EXEMPLE', 'Séjour : Colo mer',
    'Identifiant de connexion (organisateur) : demo-colo', 'Mot de passe : Code-FICTIF-Noe'].join('\n'),
  children: [
    { id: 'qa-camille', first: 'Camille', birth: '2015-05-12', sex: 'girl', pages: 2 },
    { id: 'qa-noe', first: 'Noé', birth: '2017-03-09', sex: 'boy', pages: 1 },
    { id: 'qa-lou', first: 'Lou', birth: '2014-11-21', sex: 'girl', pages: 3 }
  ],
  stays: [
    { id: 'qa-mer', centre: 'Colo mer', start: '2027-07-10', end: '2027-07-24' },
    { id: 'qa-montagne', centre: 'Colo montagne', start: '2027-08-02', end: '2027-08-16' },
    { id: 'qa-foret', centre: 'Colo forêt', start: '2027-07-05', end: '2027-07-19' }
  ],
  pairs: [['qa-camille', 'qa-mer'], ['qa-camille', 'qa-montagne'], ['qa-noe', 'qa-mer'], ['qa-lou', 'qa-foret']]
};

function initializeBrowser(data) {
  const NativeDate = Date;
  globalThis.Date = class extends NativeDate {
    constructor(...args) { super(...(args.length ? args : [data.date])); }
    static now() { return new NativeDate(data.date).getTime(); }
  };
  Object.defineProperty(navigator, 'clipboard', { configurable: true,
    value: { readText: async () => { throw new DOMException('Presse-papiers réel désactivé en QA', 'NotAllowedError'); }, writeText: async () => {} } });
  window.showDirectoryPicker = async () => { throw new DOMException('Dossiers réels désactivés en QA', 'AbortError'); };
}

async function seedBrowser(data) {
  clearTimeout(saveTimer);
  db = newDatabase();
  db.children = data.children.map(c => ({ id: c.id, person: {
    first: c.first, last: 'Exemple', birth: c.birth, sex: c.sex,
    agentFirst: 'Alex', agentLast: 'Exemple', cmcas: '123', cmcasName: 'CMCAS de démonstration', slvie: '045', nia: '1234567',
    p1First: 'Alex', p1Last: 'Exemple', p1Role: 'mother', p1Address: '12 rue des Fleurs', p1City: '75000 Ville Exemple',
    p1Phone: '0102030405', p1Mobile: '0601020304', p1Email: 'parent@example.test',
    emergencyFirst: 'Sam', emergencyLast: 'Exemple', emergencyRelation: 'Oncle', emergencyPhone: '0102030405',
    insurance: 'Assurance Exemple', insuranceContract: 'DEMO-12345', insurancePhone: '0102030405'
  }, health: { treatment: 'no', history: 'Aucun antécédent signalé.', equipment: 'Lunettes pour la lecture.',
    food: 'no', medicine: 'no', other: 'yes', allergies: 'Sensibilité au pollen. Information fictive.',
    observations: 'Prévenir la famille si nécessaire.', support: 'no', doctor: 'Dr Exemple', doctorPhone: '0102030405' }, photo: null }));
  db.stays = data.stays.map(s => ({ ...s }));
  for (const [childId, stayId] of data.pairs) {
    const d = associate(db, childId, stayId); d.id = childId + '-' + stayId;
    d.access = { organizer: 'demo-colo', password: 'Code-FICTIF-2027' };
    d.signing.signedAt = 'Ville Exemple'; d.signing.signedDate = '2027-07-01';
  }
  db.currentChildId = 'qa-camille'; db.currentDossierId = 'qa-camille-qa-mer'; db.currentStayId = 'qa-mer';
  db.vaccinationFolder = 'Vaccinations fictives';
  vaccinationHandle = null; vaccinationReady = Promise.resolve(); vaccinationFiles = new Map(); vaccinationStatus = 'ready';
  // Les trois annexes sont fabriquées en mémoire et disparaissent avec le contexte.
  for (const c of data.children) {
    const pdf = await PDFLib.PDFDocument.create(); pdf.setCreationDate(new Date(data.date)); pdf.setModificationDate(new Date(data.date));
    const font = await pdf.embedFont(PDFLib.StandardFonts.Helvetica);
    for (let i = 0; i < c.pages; i++) {
      const p = pdf.addPage([595, 842]);
      p.drawText('VACCINATION - COPIE FICTIVE', { x: 40, y: 770, size: 20, font });
      p.drawText(c.first + ' EXEMPLE - page ' + (i + 1), { x: 40, y: 730, size: 16, font });
      p.drawText('Aucune information medicale reelle.', { x: 40, y: 690, size: 12, font });
    }
    const filename = c.id + '-vaccination.pdf', bytes = await pdf.save();
    const file = new File([bytes], filename, { type: 'application/pdf' });
    vaccinationFiles.set(filename, file);
    setChildVaccination(db, c.id, await inspectVaccinationFile(file, filename));
  }
  stayDraft = null; saveBlocked = false; storageFailure = ''; tab = 'child';
  validateDatabase(db); save(true); render();
  return { children: db.children.map(c => c.id), carnets: db.dossiers.length, annexes: vaccinationFiles.size };
}

module.exports = { fixture, initializeBrowser, seedBrowser };
