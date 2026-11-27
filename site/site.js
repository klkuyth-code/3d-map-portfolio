for (const chapter of document.querySelectorAll('.chapter')) {
  const image = chapter.querySelector('.chapter-image');
  const buttons = Array.from(chapter.querySelectorAll('[data-frame]'));
  for (const button of buttons) {
    button.addEventListener('click', () => {
      if (button.getAttribute('aria-pressed') === 'true') return;
      image.src = button.dataset.frame;
      image.alt = button.dataset.description;
      for (const entry of buttons) {
        entry.setAttribute('aria-pressed', String(entry === button));
      }
      if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        image.animate([{ opacity: 0.5 }, { opacity: 1 }], { duration: 320, easing: 'ease-out' });
      }
    });
  }
}

const chapterLinks = new Map(
  Array.from(document.querySelectorAll('.directory a')).map((link) => [link.hash.slice(1), link]),
);
if ('IntersectionObserver' in window) {
  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      const link = chapterLinks.get(entry.target.id);
      if (entry.isIntersecting) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    }
  }, { rootMargin: '-40% 0px -40% 0px' });
  for (const chapter of document.querySelectorAll('.chapter')) observer.observe(chapter);
}
