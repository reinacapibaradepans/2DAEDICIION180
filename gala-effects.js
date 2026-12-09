const motion = matchMedia('(prefers-reduced-motion: reduce)');
let effects = 60;
let observer;

export function motionAllowed() {
  return !motion.matches && effects > 0;
}

export function dustMarkup(count) {
  return Array.from({ length: count }, (_, index) => {
    const x = Math.round(Math.random() * 1000) / 10;
    const y = Math.round(Math.random() * 1000) / 10;
    const duration = 11 + Math.round(Math.random() * 12);
    const delay = -(Math.round(Math.random() * duration));
    const drift = Math.round(Math.random() * 58 - 29);
    const size = index % 7 === 0 ? 3 : index % 3 === 0 ? 2 : 1;
    return `<i style="--x:${x}%;--y:${y}%;--travel:${drift}px;--size:${size}px;--duration:${duration}s;--wait:${delay}s"></i>`;
  }).join('');
}

export function setGalaEffects(settings) {
  effects = Number(settings.effects_intensity);
  const root = document.documentElement;
  root.style.setProperty('--gala-fx', String(effects / 100));
  root.classList.toggle('effects-off', effects === 0);
  root.classList.toggle('particles-off', !settings.particles_enabled);
}

export function installAtmosphere() {
  const layer = document.createElement('div');
  layer.className = 'gala-atmosphere';
  layer.setAttribute('aria-hidden', 'true');
  layer.innerHTML = `<div class="gala-light"></div><div class="gala-dust">${dustMarkup(32)}</div>`;
  document.body.prepend(layer);
  document.addEventListener('visibilitychange', () => layer.classList.toggle('paused', document.hidden));
}

export function observeGalaEntries(root) {
  observer?.disconnect();
  if (!motionAllowed() || !('IntersectionObserver' in window)) return;
  observer ??= new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      if (motionAllowed()) entry.target.classList.add('gala-entered');
      observer.unobserve(entry.target);
    }
  }, { threshold: .12 });
  root.querySelectorAll('.nominee, .gallery figure, .gallery-signoff, .home-index a').forEach(element => observer.observe(element));
}
