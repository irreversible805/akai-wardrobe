'use strict';

(() => {
  if (/[?&]demo=1/.test(window.location.search)) document.documentElement.classList.add('demo');
  const api = window.wardrobeApi;
  const rail = document.getElementById('rail');
  const toggle = document.getElementById('auto-toggle');
  const foot = document.getElementById('foot');
  const closeBtn = document.getElementById('close-btn');
  let rendered = false;

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function render(view) {
    rendered = true;
    rail.textContent = '';
    for (const o of view.outfits) {
      const card = el('button', 'outfit');
      card.type = 'button';
      card.dataset.id = o.id;
      if (o.id === view.currentId) card.classList.add('wearing');
      if (o.id === view.todayId) card.classList.add('today');
      card.title = `${o.dayName} · ${o.name}｜${o.pieces}`;

      const day = el('span', 'outfit-day', o.dayName);
      const thumb = el('span', 'outfit-thumb');
      const img = document.createElement('img');
      img.src = `assets/outfits/${o.id}.png`;
      img.alt = o.name;
      img.draggable = false;
      thumb.appendChild(img);
      const name = el('span', 'outfit-name', o.name);
      const tag = el('span', 'outfit-tag', o.tag);
      const wear = el('span', 'outfit-wear', '穿着中');

      card.append(day, thumb, name, tag, wear);
      card.addEventListener('click', () => { api.wear(o.id); });
      rail.appendChild(card);
    }

    toggle.checked = view.mode === 'weekly';
    const cur = view.outfits.find((o) => o.id === view.currentId);
    if (view.mode === 'weekly') {
      foot.textContent = `按星期自动换装中 · 今天${cur ? cur.dayName : ''}，穿着「${cur ? cur.name : ''}」`;
    } else {
      foot.textContent = `正在固定穿「${cur ? cur.name : ''}」· 打开上面的开关可恢复按星期自动换装`;
    }
  }

  toggle.addEventListener('change', () => api.setAuto(toggle.checked));
  closeBtn.addEventListener('click', () => api.closePanel());
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') api.closePanel();
  });

  api.onChanged((payload) => {
    if (payload && payload.view) render(payload.view);
  });

  api.getView().then((view) => {
    if (!rendered) render(view);
  }).catch(() => { /* ignore */ });
})();
