(() => {
  'use strict';

  const api = window.shieldApi;
  const $ = (id) => document.getElementById(id);

  const btnReturn = $('btn-return');
  const btnAbandon = $('btn-abandon');
  const btnReturnLabel = $('btn-return-label');

  const MODE_LABEL = { gentle: '温和提醒', strict: '严格护盾', lockdown: '强制锁屏' };

  const outfitParam = new URLSearchParams(window.location.search).get('outfit');
  if (outfitParam && /^[a-z0-9-]+$/.test(outfitParam)) {
    const petImg = $('shield-pet');
    if (petImg) petImg.src = `assets/outfits/${outfitParam}.png`;
  }

  let state = null;
  let busy = false;
  let abandonArmed = false;
  let abandonTimer = null;

  function fmtClock(ms) {
    const total = Math.max(0, Math.ceil(ms / 1000));
    const minutes = Math.floor(total / 60);
    const seconds = total % 60;
    return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }

  function resetAbandon() {
    abandonArmed = false;
    btnAbandon.classList.remove('armed');
    btnAbandon.textContent = '结束这一轮';
    if (abandonTimer) {
      clearTimeout(abandonTimer);
      abandonTimer = null;
    }
  }

  function updateCountdown() {
    if (!state) return;
    const session = state.session;
    const drift = Math.max(0, Date.now() - state.now);
    if (!session) {
      $('session-task').textContent = '这一轮已经结束';
      $('count-time').textContent = '00:00';
      return;
    }
    const remaining = Math.max(0, session.remainingMs - drift);
    $('count-time').textContent = fmtClock(remaining);
    const ratio = session.plannedMs > 0
      ? Math.min(1, Math.max(0, (session.plannedMs - remaining) / session.plannedMs))
      : 0;
    $('session-progress-fill').style.width = `${(ratio * 100).toFixed(1)}%`;
  }

  function render(next) {
    if (!next) return;
    state = next;
    const name = next.callName || '你';
    const mode = next.mode || 'strict';
    $('mode-chip').textContent = MODE_LABEL[mode] || '专注护盾';
    $('quote').textContent = mode === 'lockdown'
      ? `${name}，这一轮尚未结束。把它走完，再从容去做别的。`
      : `${name}，先不必急着去看别的。把这一轮走完，书还翻在原处。`;

    const info = next.info || {};
    $('reason-text').textContent = info.reason || '娱乐内容';
    const rawTitle = info.title ? String(info.title) : '';
    $('reason-title').textContent = rawTitle ? `窗口：${rawTitle.slice(0, 120)}` : '已识别到娱乐窗口';

    const session = next.session;
    if (session) {
      const minutes = Math.round(session.plannedMs / 60000);
      $('session-task').textContent = `「${session.task}」 · ${minutes} 分钟`;
      $('session-mode').textContent = MODE_LABEL[session.mode] || MODE_LABEL[mode] || '专注护盾';
      $('count-meta').textContent = `护盾第 ${session.shieldCount || 1} 次 · 本轮提醒累计 ${session.distractions || 0} 次`;
    }
    updateCountdown();
  }

  btnReturn.addEventListener('click', async () => {
    if (busy) return;
    busy = true;
    resetAbandon();
    btnReturn.disabled = true;
    btnAbandon.disabled = true;
    btnReturnLabel.textContent = '正在回到书桌…';
    try {
      await api.returnToStudy();
    } catch {
      busy = false;
      btnReturn.disabled = false;
      btnAbandon.disabled = false;
      btnReturnLabel.textContent = '回到书桌，继续专注';
    }
  });

  btnAbandon.addEventListener('click', async () => {
    if (busy) return;
    if (!abandonArmed) {
      abandonArmed = true;
      btnAbandon.classList.add('armed');
      btnAbandon.textContent = '再点一次，确认放弃';
      abandonTimer = setTimeout(resetAbandon, 4000);
      return;
    }
    busy = true;
    resetAbandon();
    btnReturn.disabled = true;
    btnAbandon.disabled = true;
    btnAbandon.textContent = '正在收书…';
    try {
      await api.abandon();
    } catch {
      busy = false;
      btnReturn.disabled = false;
      btnAbandon.disabled = false;
      btnAbandon.textContent = '结束这一轮';
    }
  });

  window.addEventListener('contextmenu', (event) => event.preventDefault());

  api.onState(render);
  api.getState().then(render).catch(() => {});
  setInterval(updateCountdown, 200);
})();
