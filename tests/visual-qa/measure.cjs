'use strict';

// Évalué dans la page : indices de lisibilité, pas un certificat d'accessibilité.
function measureBrowser() {
  const modal = document.querySelector('dialog[open]');
  const visible = e => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden' && !e.closest('[hidden]') && (!modal || modal.contains(e));
  const label = e => (e.getAttribute('aria-label') || e.innerText || e.getAttribute('placeholder') || e.id || e.tagName).trim().slice(0, 120);
  const rect = e => { const r = e.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y + scrollY), width: Math.round(r.width), height: Math.round(r.height) }; };
  const rgba = s => { const v = s.match(/[\d.]+/g); return v ? [Number(v[0]), Number(v[1]), Number(v[2]), v[3] === undefined ? 1 : Number(v[3])] : [0, 0, 0, 0]; };
  const blend = (a, b) => a.slice(0, 3).map((v, i) => v * a[3] + b[i] * (1 - a[3]));
  const background = e => {
    const chain = []; for (let node = e; node; node = node.parentElement) chain.push(rgba(getComputedStyle(node).backgroundColor));
    return chain.reverse().reduce((color, c) => blend(c, color), [255, 255, 255]);
  };
  const lum = rgb => rgb.map(v => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }).reduce((n, v, i) => n + v * [.2126, .7152, .0722][i], 0);
  const texts = [...document.querySelectorAll('label,p,small,summary,button,h1,h2,h3,h4,.caption,.nav-group-title,.hint')]
    .filter(e => visible(e) && !e.closest('#paper') && e.textContent.trim());
  const smallText = texts.filter(e => parseFloat(getComputedStyle(e).fontSize) < 12).map(e => ({ text: label(e), px: parseFloat(getComputedStyle(e).fontSize), ...rect(e) }));
  const contrast = texts.filter(e => !e.matches(':disabled') && !e.querySelector('button,input,select')).map(e => {
    const css = getComputedStyle(e), bg = background(e), fg = blend(rgba(css.color), bg), a = lum(fg), b = lum(bg);
    return { text: label(e), ratio: Number(((Math.max(a, b) + .05) / (Math.min(a, b) + .05)).toFixed(2)), color: css.color, px: parseFloat(css.fontSize) };
  }).filter(t => t.ratio < 4.5);
  const controls = [...document.querySelectorAll('button,input,select,textarea,a,summary')].filter(e => visible(e) && !e.closest('#paper'));
  const inHorizontalScroller = e => {
    for (let n = e.parentElement; n; n = n.parentElement) if (/(auto|scroll)/.test(getComputedStyle(n).overflowX) && n.scrollWidth > n.clientWidth) return true;
    return false;
  };
  const overflow = controls.filter(e => { const r = e.getBoundingClientRect(); return (r.left < -1 || r.right > innerWidth + 1) && !inHorizontalScroller(e); }).map(e => ({ text: label(e), ...rect(e) }));
  const clippedLabels = controls.filter(e => e.matches('button,summary') && e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).overflowX === 'hidden').map(e => ({ text: label(e), ...rect(e) }));
  const fixedClipping = controls.filter(e => {
    const r = e.getBoundingClientRect(); if (r.top >= -1 && r.bottom <= innerHeight + 1) return false;
    for (let node = e; node; node = node.parentElement) {
      const css = getComputedStyle(node);
      if (/(auto|scroll)/.test(css.overflowY) && node.scrollHeight > node.clientHeight) return false;
      if (css.position === 'fixed') return true;
    }
    return false;
  }).map(e => ({ text: label(e), ...rect(e) }));
  const smallTargets = controls.filter(e => e.matches('button,summary,a') && (e.getBoundingClientRect().width < 24 || e.getBoundingClientRect().height < 24)).map(e => ({ text: label(e), ...rect(e) }));
  return {
    viewport: { width: innerWidth, height: innerHeight }, scrollY: Math.round(scrollY),
    document: { width: document.documentElement.scrollWidth, height: document.documentElement.scrollHeight },
    horizontalOverflow: document.documentElement.scrollWidth > innerWidth + 1,
    headings: [...document.querySelectorAll('h1,h2,h3,h4')].filter(visible).map(e => ({ level: e.tagName, text: label(e), ...rect(e) })),
    smallText, contrast, overflow, clippedLabels, fixedClipping, smallTargets,
    previewTop: document.querySelector('.preview-panel') ? rect(document.querySelector('.preview-panel')).y : null,
    vaccinationTop: document.querySelector('#vaccination-panel') ? rect(document.querySelector('#vaccination-panel')).y : null
  };
}

module.exports = { measureBrowser };
