'use strict';

// Shuffle-bag rotation: draw items from a pool without repeats until the bag is
// exhausted, then refill while keeping the last drawn item for the end.
function ensureRotation(meta) {
  if (!meta || typeof meta !== 'object') return null;
  if (!meta.rotation || typeof meta.rotation !== 'object') meta.rotation = {};
  return meta.rotation;
}

function sanitizeBag(bag, size) {
  if (!Array.isArray(bag)) return [];
  const seen = new Set();
  const clean = [];
  for (const value of bag) {
    const n = Number(value);
    if (!Number.isInteger(n) || n < 0 || n >= size || seen.has(n)) continue;
    seen.add(n);
    clean.push(n);
  }
  return clean;
}

function shuffle(list, random = Math.random) {
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.min(i, Math.floor(random() * (i + 1)));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function drawFresh(meta, key, size, random = Math.random) {
  if (!Number.isInteger(size) || size <= 0) return -1;
  if (size === 1) return 0;
  const rotation = ensureRotation(meta);
  if (!rotation) return Math.min(size - 1, Math.floor(random() * size));
  const previous = rotation[key] && typeof rotation[key] === 'object' ? rotation[key] : null;
  const lastValid = previous && Number.isInteger(previous.last) && previous.last >= 0 && previous.last < size
    ? previous.last
    : -1;
  let bag = previous ? sanitizeBag(previous.bag, size) : [];
  if (!bag.length) {
    const refill = [];
    for (let i = 0; i < size; i += 1) {
      if (i !== lastValid) refill.push(i);
    }
    bag = shuffle(refill, random);
  }
  const index = bag.pop();
  rotation[key] = { bag, last: index };
  return index;
}

module.exports = { drawFresh, ensureRotation, sanitizeBag, shuffle };
