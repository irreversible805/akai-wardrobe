(() => {
  const api = window.guideApi;
  if (!api) return;

  document.addEventListener('pointerdown', (event) => {
    if (event.button === 0) {
      event.preventDefault();
      api.pick(event.clientX, event.clientY);
    } else if (event.button === 2) {
      event.preventDefault();
      api.cancel();
    }
  });
  document.addEventListener('contextmenu', (event) => event.preventDefault());
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') api.cancel();
  });
})();
