'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { SCIENTISTS } = require('../src/scientists');
const { FIGURES, FOREIGN_SCIENTISTS, HISTORY_FIGURES } = require('../src/figures');
const cache = require('../src/data/scientist-bios.json');
const stories = require('../src/data/scientist-stories.json');
const figureCache = require('../src/data/figure-bios.json');
const {
  BAIKE_URL,
  BIO_MAX_CHARS,
  CHUNK_MAX_CHARS,
  decodeEntities,
  parseBaikeHtml,
  cleanBioText,
  splitBioChunks,
  chunkDurationMs,
  pickNextScientist,
  markBioTold,
  fetchOnlineBio,
  findBio,
} = require('../src/bios');

const QIAN_HTML = '<!DOCTYPE html><html><head><title>钱学森（中国航天事业奠基人、杰出科学家）_百度百科</title>'
  + '<meta name="description" content="钱学森（1911年12月11日—2009年10月31日），出生于上海，祖籍浙江省杭州市，著名航天科学家，中国科学院、中国工程院资深院士。1994年当选为中国工程院院士。钱学森开创了工程控制论、物理力学两门新兴学科，为人类科学事业的发展作出了重要贡献。" /></head><body></body></html>';

function fakeFetch(html, ok = true) {
  const calls = [];
  const impl = async (url, options) => {
    calls.push({ url, options });
    return { ok, text: async () => html };
  };
  impl.calls = calls;
  return impl;
}

test('bios: parseBaikeHtml reads title and description in either attribute order', () => {
  const a = parseBaikeHtml(QIAN_HTML);
  assert.equal(a.title, '钱学森（中国航天事业奠基人、杰出科学家）');
  assert.ok(a.description.startsWith('钱学森（1911年12月11日—2009年10月31日）'));
  const reversed = parseBaikeHtml('<html><head><title>于敏_百度百科</title><meta content="于敏（1926年—2019年），核物理学家。&quot;两弹一星&quot;功勋奖章获得者。&nbsp;简介。" name="description"></head></html>');
  assert.equal(reversed.title, '于敏');
  assert.equal(reversed.description, '于敏（1926年—2019年），核物理学家。"两弹一星"功勋奖章获得者。 简介。');
  assert.deepEqual(parseBaikeHtml(''), { title: '', description: '' });
  assert.equal(decodeEntities('A&amp;B&#x4e2d;&#25991;&unknown;'), 'A&B中文&unknown;');
});

test('bios: cleanBioText strips references, collapses whitespace and ends on a full sentence', () => {
  assert.equal(cleanBioText('钱学森[1]（1911年—2009年）[2][3]。'), '钱学森（1911年—2009年）。');
  assert.equal(cleanBioText('  hello\u3000world…  '), 'hello world。');
  const long = '这是一段测试用的句子，用来验证截断不会把话说到一半。'.repeat(20);
  const trimmed = cleanBioText(long);
  assert.ok(Array.from(trimmed).length <= BIO_MAX_CHARS);
  assert.ok(trimmed.endsWith('。'));
  assert.ok(!trimmed.includes('。。'));
  const noPunct = cleanBioText('啊'.repeat(500));
  assert.ok(noPunct.startsWith('啊啊啊'));
  assert.ok(noPunct.endsWith('。'));
  assert.ok(Array.from(noPunct).length <= BIO_MAX_CHARS + 1);
  assert.equal(cleanBioText('   '), '');
});

test('bios: splitBioChunks respects the bubble budget and keeps every character in order', () => {
  const text = '第一句话。第二句话比较长一点，带着逗号和顿号、以及分号；还有别的。'
    + '接着是一句很长很长的话，前半句已经够长了，后半句也不短，它会被按照逗号拆开，然后重新打包成几段看看效果。'
    + '最后收尾！还有一问？';
  const chunks = splitBioChunks(text);
  assert.ok(chunks.length >= 2);
  for (const chunk of chunks) {
    assert.ok(chunk.length > 0);
    assert.ok(Array.from(chunk).length <= CHUNK_MAX_CHARS, `too long (${Array.from(chunk).length}): ${chunk}`);
  }
  assert.equal(chunks.join(''), text);
  const hard = splitBioChunks('啊'.repeat(100));
  assert.deepEqual(hard.map((chunk) => chunk.length), [46, 46, 8]);
  assert.deepEqual(splitBioChunks('   '), []);
  assert.ok(splitBioChunks('短句。', 2).every((chunk) => Array.from(chunk).length <= 2));
});

test('bios: chunkDurationMs reads at 0.2 seconds per character with a floor', () => {
  assert.equal(chunkDurationMs('好'), 700);
  assert.equal(chunkDurationMs('好'.repeat(10)), 2000);
  assert.equal(chunkDurationMs('好'.repeat(46)), 9200);
  assert.equal(chunkDurationMs(''), 700);
  assert.equal(chunkDurationMs('好'.repeat(20), 500), 10000);
  assert.equal(chunkDurationMs('好'.repeat(4), 500), 2000);
});

test('bios: pickNextScientist tells everyone once before the least-recently-told returns', () => {
  const roster = [
    { id: 'a', name: '甲', field: '数学家' },
    { id: 'b', name: '乙', field: '物理学家' },
    { id: 'c', name: '丙', field: '化学家' },
  ];
  const meta = {};
  const order = [];
  for (let i = 0; i < 3; i += 1) {
    const picked = pickNextScientist(roster, meta, { random: () => 0 });
    order.push(picked.id);
    markBioTold(meta, picked.id, 1000 + i);
  }
  assert.deepEqual([...order].sort(), ['a', 'b', 'c']);
  assert.equal(pickNextScientist(roster, meta, { random: () => 0 }).id, 'a');
  assert.equal(meta.lastBioId, 'c');
  const tie = { told: { a: 5, b: 5, c: 9 }, lastBioId: 'b' };
  assert.equal(pickNextScientist(roster, tie, { random: () => 0 }).id, 'a');
  const solo = { told: { a: 5, b: 9, c: 9 }, lastBioId: 'a' };
  assert.equal(pickNextScientist(roster, solo, { random: () => 0 }).id, 'a');
  assert.equal(pickNextScientist([], {}), null);
  assert.equal(pickNextScientist(null, null), null);
  const fresh = {};
  markBioTold(fresh, 'x', 123);
  assert.deepEqual(fresh.told, { x: 123 });
  assert.equal(fresh.lastBioId, 'x');
  markBioTold(null, 'x', 1);
});

test('bios: fetchOnlineBio reads the Baike abstract and never throws', async () => {
  const impl = fakeFetch(QIAN_HTML);
  const online = await fetchOnlineBio('钱学森', { fetchImpl: impl, timeoutMs: 3000 });
  assert.equal(online.source, 'baike');
  assert.equal(online.title, '钱学森（中国航天事业奠基人、杰出科学家）');
  assert.ok(online.text.startsWith('钱学森（1911年12月11日'));
  assert.ok(online.text.endsWith('重要贡献。'));
  assert.equal(impl.calls[0].url, `${BAIKE_URL}${encodeURIComponent('钱学森')}`);
  assert.match(impl.calls[0].options.headers['User-Agent'], /Mozilla/);

  assert.equal(await fetchOnlineBio('钱学森', { fetchImpl: fakeFetch(QIAN_HTML, false) }), null);
  assert.equal(await fetchOnlineBio('钱学森', { fetchImpl: async () => { throw new Error('network down'); } }), null);
  const wrong = '<title>别人_百度百科</title><meta name="description" content="另一位科学家的简介，内容足够长足够长足够长足够长足够长足够长足够长足够长足够长。">';
  assert.equal(await fetchOnlineBio('钱学森', { fetchImpl: fakeFetch(wrong) }), null);
  const short = '<title>钱学森_百度百科</title><meta name="description" content="钱学森，科学家。">';
  assert.equal(await fetchOnlineBio('钱学森', { fetchImpl: fakeFetch(short) }), null);
  const slow = (url, options) => new Promise((resolve, reject) => {
    options.signal.addEventListener('abort', () => reject(new Error('aborted')));
  });
  assert.equal(await fetchOnlineBio('钱学森', { fetchImpl: slow, timeoutMs: 1000 }), null);
});

test('bios: findBio prefers the live lookup and falls back to the bundled cache', async () => {
  const qian = { id: 'qian-xuesen', name: '钱学森', field: '航天科学家' };
  const cached = cache.bios['qian-xuesen'].text;
  const live = await findBio(qian, cached, { fetchImpl: fakeFetch(QIAN_HTML) });
  assert.equal(live.source, 'baike');
  assert.equal(live.cached, false);
  const offline = await findBio(qian, cached, { fetchImpl: async () => { throw new Error('offline'); } });
  assert.equal(offline.source, 'cache');
  assert.equal(offline.cached, true);
  assert.ok(offline.text.includes('钱学森'));
  const skipped = await findBio(qian, cached, { online: false });
  assert.equal(skipped.source, 'cache');
  const none = await findBio(qian, '', { fetchImpl: async () => { throw new Error('offline'); } });
  assert.equal(none, null);
  assert.equal(await findBio(null, cached), null);
});

test('bios: foreign scientists and historical figures ship with curated inspirational stories', () => {
  assert.ok(FOREIGN_SCIENTISTS.length >= 30, `foreign roster too small: ${FOREIGN_SCIENTISTS.length}`);
  assert.ok(HISTORY_FIGURES.length >= 20, `history roster too small: ${HISTORY_FIGURES.length}`);
  const ids = new Set(SCIENTISTS.map((item) => item.id));
  const names = new Set(SCIENTISTS.map((item) => item.name));
  assert.equal(figureCache.count, FIGURES.length);
  assert.deepEqual(Object.keys(figureCache.bios).sort(), FIGURES.map((item) => item.id).sort());
  for (const figure of FIGURES) {
    assert.ok(figure.id && figure.name && figure.field, `incomplete entry ${JSON.stringify(figure)}`);
    assert.ok(['foreign', 'history'].includes(figure.group), `bad group for ${figure.id}`);
    assert.equal(figure.curated, true, `${figure.id} should be marked curated`);
    assert.ok(!ids.has(figure.id), `duplicate id ${figure.id}`);
    assert.ok(!names.has(figure.name), `duplicate name ${figure.name}`);
    ids.add(figure.id);
    names.add(figure.name);
    const entry = figureCache.bios[figure.id];
    assert.ok(entry && typeof entry.text === 'string', `missing curated bio for ${figure.id}`);
    const len = Array.from(entry.text).length;
    assert.ok(len >= 60 && len <= BIO_MAX_CHARS, `curated bio length for ${figure.id}: ${len}`);
    assert.ok(entry.text.includes(figure.name), `curated bio should mention ${figure.name}`);
    assert.equal(cleanBioText(entry.text), entry.text, `curated bio should already be clean: ${figure.id}`);
    const chunks = splitBioChunks(entry.text);
    assert.ok(chunks.length >= 3, `curated bio should span several bubbles: ${figure.id}`);
    for (const chunk of chunks) {
      assert.ok(Array.from(chunk).length <= CHUNK_MAX_CHARS, `chunk too long for ${figure.id}`);
      assert.ok(chunkDurationMs(chunk) >= 700);
    }
    assert.equal(chunks.join('').replace(/\s+/g, ''), entry.text.replace(/\s+/g, ''), `chunk text mismatch for ${figure.id}`);
  }
});

test('bios: every Chinese scientist ships with a curated hardship-to-triumph story', () => {
  assert.ok(SCIENTISTS.every((item) => item.curated === true), 'all Chinese scientists should be curated');
  assert.equal(stories.count, SCIENTISTS.length);
  assert.equal(stories.count, 85);
  assert.deepEqual(Object.keys(stories.bios).sort(), SCIENTISTS.map((item) => item.id).sort());
  for (const scientist of SCIENTISTS) {
    const entry = stories.bios[scientist.id];
    assert.ok(entry && typeof entry.text === 'string', `missing story for ${scientist.id}`);
    const len = Array.from(entry.text).length;
    assert.ok(len >= 60 && len <= BIO_MAX_CHARS, `story length for ${scientist.id}: ${len}`);
    assert.ok(entry.text.includes(scientist.name), `story should mention ${scientist.name}`);
    assert.equal(cleanBioText(entry.text), entry.text, `story should already be clean: ${scientist.id}`);
    assert.ok(!/先生|啃/.test(entry.text), `story should stay neutral and literary: ${scientist.id}`);
    const chunks = splitBioChunks(entry.text);
    assert.ok(chunks.length >= 3, `story should span several bubbles: ${scientist.id}`);
    for (const chunk of chunks) {
      assert.ok(Array.from(chunk).length <= CHUNK_MAX_CHARS, `chunk too long for ${scientist.id}`);
      assert.ok(chunkDurationMs(chunk) >= 700);
    }
    assert.equal(chunks.join('').replace(/\s+/g, ''), entry.text.replace(/\s+/g, ''), `chunk text mismatch for ${scientist.id}`);
  }
});

test('bios: curated Chinese scientists are told straight from the bundle without any network lookup', async () => {
  for (const id of ['qian-xuesen', 'yuan-longping', 'tu-youyou']) {
    const scientist = SCIENTISTS.find((item) => item.id === id);
    const cached = stories.bios[id].text;
    assert.equal(scientist.curated, true);
    const impl = fakeFetch(QIAN_HTML);
    const result = await findBio(scientist, cached, { fetchImpl: impl });
    assert.equal(result.source, 'curated');
    assert.equal(result.cached, true);
    assert.equal(result.text, cached);
    assert.equal(impl.calls.length, 0, `${id} must not trigger a network lookup`);
  }
});

test('bios: telling rotates onto foreign and historical figures once the Chinese roster is told', () => {
  const roster = [...SCIENTISTS, ...FIGURES];
  const meta = { told: {}, lastBioId: '' };
  for (const scientist of SCIENTISTS) markBioTold(meta, scientist.id, 1000);
  const picked = pickNextScientist(roster, meta, { random: () => 0.5 });
  assert.ok(picked && picked.curated === true, `expected a curated figure, got ${picked && picked.id}`);
  const forced = pickNextScientist(roster, meta, { onlyId: 'marie-curie' });
  assert.equal(forced.id, 'marie-curie');
  assert.notEqual(pickNextScientist(roster, meta, { onlyId: 'no-such-id', random: () => 0 }).id, 'no-such-id');
  // Untold figures are picked first even while Chinese scientists remain untold.
  const partial = { told: {}, lastBioId: '' };
  for (const scientist of SCIENTISTS) partial.told[scientist.id] = 1000;
  delete partial.told[SCIENTISTS[0].id];
  const first = pickNextScientist(roster, partial, { random: () => 0 });
  assert.equal(first.id, SCIENTISTS[0].id);
});

test('bios: findBio serves curated stories straight from the bundle without going online', async () => {
  const curie = FIGURES.find((item) => item.id === 'marie-curie');
  const cached = figureCache.bios['marie-curie'].text;
  const impl = fakeFetch(QIAN_HTML);
  const curated = await findBio(curie, cached, { fetchImpl: impl });
  assert.equal(curated.source, 'curated');
  assert.equal(curated.cached, true);
  assert.equal(curated.text, cached);
  assert.equal(impl.calls.length, 0, 'curated figures must not trigger a network lookup');

  const newton = FIGURES.find((item) => item.id === 'isaac-newton');
  const offline = await findBio(newton, figureCache.bios['isaac-newton'].text, { fetchImpl: async () => { throw new Error('offline'); } });
  assert.equal(offline.source, 'curated');

  // If a curated text ever went missing, the normal online→cache path still applies.
  const html = '<html><head><title>居里夫人_百度百科</title><meta name="description" content="居里夫人（1867年11月7日—1934年7月3日），出生于波兰华沙，波兰裔法国物理学家、化学家，放射性研究的先驱，两度获得诺贝尔奖，是历史上第一位两度获得诺贝尔奖的科学家。"></head></html>';
  const live = await findBio(curie, '', { fetchImpl: fakeFetch(html) });
  assert.equal(live.source, 'baike');
  assert.ok(live.text.startsWith('居里夫人（1867年'));
  assert.equal(await findBio(curie, '', { fetchImpl: async () => { throw new Error('offline'); } }), null);
});

test('bios: the roster and bundled cache are large, unique and ready to speak', () => {
  assert.ok(SCIENTISTS.length >= 80, `roster too small: ${SCIENTISTS.length}`);
  const ids = new Set();
  const names = new Set();
  assert.ok(cache.count >= 80);
  for (const scientist of SCIENTISTS) {
    assert.ok(scientist.id && scientist.name && scientist.field, `incomplete entry ${JSON.stringify(scientist)}`);
    assert.ok(!ids.has(scientist.id), `duplicate id ${scientist.id}`);
    assert.ok(!names.has(scientist.name), `duplicate name ${scientist.name}`);
    ids.add(scientist.id);
    names.add(scientist.name);
    const entry = cache.bios[scientist.id];
    assert.ok(entry && typeof entry.text === 'string', `missing cached bio for ${scientist.id}`);
    assert.ok(entry.text.length >= 60, `cached bio too short for ${scientist.id}: ${entry.text.length}`);
    assert.ok(entry.text.includes(scientist.name), `cached bio should mention ${scientist.name}`);
    assert.equal(cleanBioText(entry.text), entry.text, `cached bio should already be clean: ${scientist.id}`);
    const chunks = splitBioChunks(entry.text);
    assert.ok(chunks.length >= 1, `no chunks for ${scientist.id}`);
    for (const chunk of chunks) {
      assert.ok(Array.from(chunk).length <= CHUNK_MAX_CHARS, `chunk too long for ${scientist.id}`);
      assert.ok(chunkDurationMs(chunk) >= 700);
    }
    assert.equal(chunks.join('').replace(/\s+/g, ''), entry.text.replace(/\s+/g, ''), `chunk text mismatch for ${scientist.id}`);
  }
});
