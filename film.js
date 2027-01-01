// Film on the start page: loops without sound, can be paused, stands still when the device asks for less motion or less data.
// <figure class="film" data-film="film/atlas"><video muted loop playsinline preload="none" controls aria-label="…" data-de="…"></video></figure>
// Files: <data-film>-<en|de>-<light|dark>.mp4 and .jpg
(() => {
  const ICON = { pause: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 2h3.5v12H3zM9.5 2H13v12H9.5z"/></svg>', play: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2l9.5 6L4 14z"/></svg>' };
  const WORD = { en: { pause: 'Pause the film', play: 'Play the film' }, de: { pause: 'Film anhalten', play: 'Film abspielen' } };
  const dark = matchMedia('(prefers-color-scheme: dark)'), still = matchMedia('(prefers-reduced-motion: reduce)');
  const lang = () => (document.documentElement.lang || 'en').startsWith('de') ? 'de' : 'en';
  function start(box) {
    const v = box.querySelector('video'), b = document.createElement('button');
    b.type = 'button'; v.removeAttribute('controls'); v.muted = true; box.append(b);
    let want = !still.matches && !navigator.connection?.saveData, seen = false;
    const draw = () => { const k = v.paused ? 'play' : 'pause'; b.innerHTML = ICON[k]; b.setAttribute('aria-label', WORD[lang()][k]); };
    const go = () => { if (want && seen) v.play().catch(draw); else v.pause(); draw(); };
    function file() {
      const t = document.documentElement.dataset.theme, f = `${box.dataset.film}-${lang()}-${(t ? t === 'dark' : dark.matches) ? 'dark' : 'light'}`;
      if (box.dataset.now !== f) { box.dataset.now = f; v.poster = f + '.jpg'; v.src = f + '.mp4'; }
      v.dataset.en ??= v.getAttribute('aria-label') || ''; v.setAttribute('aria-label', lang() === 'de' && v.dataset.de || v.dataset.en);
      go();
    }
    b.addEventListener('click', () => { want = v.paused; seen = true; go(); });
    v.addEventListener('play', draw); v.addEventListener('pause', draw);
    new IntersectionObserver(e => { seen = e[0].isIntersecting; go(); }, { threshold: .25 }).observe(box);
    dark.addEventListener('change', file);
    new MutationObserver(file).observe(document.documentElement, { attributes: true, attributeFilter: ['lang', 'data-theme'] });
    file();
  }
  const all = () => document.querySelectorAll('.film[data-film]:not([data-now])').forEach(start);
  window.vibebimFilm = all;  // for pages that are drawn by a script
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', all); else all();
})();
