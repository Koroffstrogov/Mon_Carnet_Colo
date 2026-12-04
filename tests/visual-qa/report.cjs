'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const os = require('node:os');
const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex');

function dependency(name, override) {
  const candidates = [override, name, path.join(os.homedir(), '.cache', 'codex-runtimes', 'codex-primary-runtime', 'dependencies', 'node', 'node_modules', name)].filter(Boolean);
  for (const candidate of candidates) { try { return require(candidate); } catch (e) { if (e.code !== 'MODULE_NOT_FOUND') throw e; } }
  throw new Error(`Module ${name} introuvable. Installer séparément ce module, ou définir ${name === 'playwright' ? 'PLAYWRIGHT_MODULE_PATH' : 'QA_PNGJS_MODULE_PATH'}. Aucune installation n’est effectuée automatiquement.`);
}

function comparePixels(a, b, PNG, threshold = 16) {
  const before = PNG.sync.read(a), after = PNG.sync.read(b);
  if (before.width !== after.width || before.height !== after.height) return { status: 'dimensions', before: [before.width, before.height], after: [after.width, after.height] };
  const diff = new PNG({ width: before.width, height: before.height }); let changed = 0;
  for (let i = 0; i < after.data.length; i += 4) {
    const delta = Math.max(...[0, 1, 2, 3].map(c => Math.abs(before.data[i + c] - after.data[i + c])));
    if (delta > threshold) { changed++; diff.data.set([220, 0, 80, 255], i); }
    else { const shade = Math.round((after.data[i] + after.data[i + 1] + after.data[i + 2]) / 3 * .3 + 178); diff.data.set([shade, shade, shade, 255], i); }
  }
  return { status: changed ? 'changed' : 'same', changed, ratio: changed / (after.width * after.height), diff: PNG.sync.write(diff) };
}

function reportHTML(manifest, review = {}) {
  const rows = manifest.captures.map(c => {
    const note = review.captures?.[c.id], accepted = note?.sha256 === c.sha256;
    const details = accepted ? `<p><strong>${escape(note.health)}</strong> · capture examinée</p>${(note.notes || []).map(n => `<p>${escape(n)}</p>`).join('')}` : '<p class="muted">Capture automatique : examen visuel à faire.</p>';
    const checks = [c.metrics.horizontalOverflow ? 'Débordement horizontal' : '', c.metrics.overflow.length ? `${c.metrics.overflow.length} contrôles hors largeur` : '', c.metrics.clippedLabels.length ? `${c.metrics.clippedLabels.length} libellés coupés` : '', c.metrics.fixedClipping?.length ? `${c.metrics.fixedClipping.length} commandes fixes hors hauteur` : ''].filter(Boolean);
    const comparison = c.comparison ? `<p>Comparaison : ${escape(c.comparison.status)}${c.comparison.ratio !== undefined ? ' · ' + (c.comparison.ratio * 100).toFixed(2) + ' % de pixels différents' : ''}${c.comparison.file ? ` · <a href="${escape(c.comparison.file)}">voir les différences</a>` : ''}</p>` : '';
    return `<article id="${escape(c.id)}"><h2>${c.step}. ${escape(c.title)} <small>${escape(c.viewport)} · ${c.width} × ${c.height}</small></h2>${details}<p class="${checks.length ? 'warning' : 'muted'}">${escape(checks.join(' · ') || 'Aucun débordement horizontal détecté.')}</p>${comparison}<a href="${escape(c.file)}"><img src="${escape(c.viewportFile)}" alt="${escape(c.title + ' — ' + c.viewport)}" loading="lazy"></a><p><a href="${escape(c.file)}">Capture de la page entière</a> · ${c.metrics.document.height} px de hauteur</p><details><summary>Mesures de lisibilité</summary><p>${c.metrics.smallText.length} textes de moins de 12 px · ${c.metrics.contrast.length} contrastes à vérifier · ${c.metrics.smallTargets.length} petites cibles. Les champs de l’aperçu papier sont exclus de ces comptages.</p><pre>${escape(JSON.stringify(c.metrics, null, 2))}</pre></details></article>`;
  }).join('');
  const findings = (review.findings || []).map(f => `<li><strong>${escape(f.priority)} · ${escape(f.title)}</strong><p>${escape(f.note)}</p><p>${(f.captures || []).map(id => `<a href="#${escape(id)}">${escape(id)}</a>`).join(' · ')}</p></li>`).join('');
  return `<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; base-uri 'none'"><title>QA visuelle — Mon carnet colo</title><style>body{font:16px/1.5 system-ui,sans-serif;color:#261d2b;background:#f5f4f8;margin:0}main{max-width:1200px;margin:auto;padding:28px}header,article{background:white;border:1px solid #ded7e2;border-radius:12px;padding:24px;margin-bottom:24px}h1{font-size:28px}h2{font-size:21px}small,.muted{color:#62596a}h2 small{display:block;font-size:14px;font-weight:400}a{color:#a21051}img{display:block;max-width:100%;height:auto;border:1px solid #ddd}pre{overflow:auto;font-size:12px;max-height:450px}.warning{color:#9d3200}nav{display:flex;gap:12px;flex-wrap:wrap}details{margin-top:12px}</style><main><header><h1>Mon carnet colo · QA visuelle</h1><p>${manifest.captures.length} captures · ${escape(manifest.createdAt)} · navigateur ${escape(manifest.browser)}</p><p>Ouverture directe en <strong>file://</strong>, profil temporaire, stockage isolé, réseau bloqué. Trois enfants et leurs PDF sont entièrement fictifs. L’application source n’est pas modifiée.</p>${review.summary ? `<p><strong>${escape(review.summary)}</strong></p>` : '<p>Ce rapport rassemble les captures et des indices automatiques. Il ne remplace pas l’examen visuel.</p>'}${findings ? `<h2>Priorités de la revue</h2><ol>${findings}</ol>` : ''}<p>Limites : Chromium uniquement ; aucune certification d’accessibilité ; pas de lecteur d’écran ni d’imprimante réelle. Les contrastes et petites cibles sont des points à vérifier, pas des verdicts automatiques. Une différence de pixels peut venir du navigateur ou des polices.</p><p>Contrôles techniques : ${manifest.errors.length ? escape(manifest.errors.join(' · ')) : 'aucune erreur JavaScript ni tentative réseau.'}</p><p>Source SHA-256 : <code>${escape(manifest.source.sha256)}</code></p><nav>${manifest.captures.map(c => `<a href="#${escape(c.id)}">${c.step}. ${escape(c.title)} (${escape(c.viewport)})</a>`).join('')}</nav></header>${rows}</main></html>`;
}

async function writeReport(directory, manifest, review) {
  await fs.writeFile(path.join(directory, 'index.html'), reportHTML(manifest, review), 'utf8');
}

module.exports = { dependency, hash, escape, comparePixels, reportHTML, writeReport };
