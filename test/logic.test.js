'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  sanitizeConfig,
  classifyWindow,
  FocusEngine,
  DistractionGuard,
  dayKey,
  recentDays,
} = require('../src/logic');

const cfg = (overrides = {}) => sanitizeConfig({
  gentleSeconds: 4,
  escalateSeconds: 7,
  mode: 'strict',
  ...overrides,
});

const BILI = { process: 'msedge', title: '【4K】演唱会全程 - 哔哩哔哩_bilibili', hwnd: '101' };
const QODER = { process: 'Qoder CN', title: 'Qoder CN', hwnd: '102' };
const STUDY_VIDEO = { process: 'msedge', title: '【公开课】机器学习 第 3 讲 - 哔哩哔哩', hwnd: '103' };

test('classifyWindow: study apps win, own window ignored, blocked process and keywords detected', () => {
  const config = cfg();
  assert.equal(classifyWindow(QODER, config).distraction, false);
  assert.equal(classifyWindow({ process: 'QoderBuddy', title: '阿楷学习搭子' }, config).distraction, false);
  assert.equal(classifyWindow({ process: 'msedge', title: '阿楷的摸鱼警报' }, config).distraction, false);

  const steam = classifyWindow({ process: 'steam.exe', title: 'Steam' }, config);
  assert.equal(steam.distraction, true);
  assert.equal(steam.category, 'process');

  const bili = classifyWindow(BILI, config);
  assert.equal(bili.distraction, true);
  assert.equal(bili.category, 'title');
  assert.equal(bili.matched, 'bilibili');

  const study = classifyWindow(STUDY_VIDEO, config);
  assert.equal(study.distraction, false);
  assert.equal(study.category, 'study');

  const neutral = classifyWindow({ process: 'msedge', title: 'Google 搜索' }, config);
  assert.equal(neutral.distraction, false);
  assert.equal(neutral.category, 'neutral');
});

test('classifyWindow: bilibili desktop client video windows stay distractions, whitelist still exempts study videos', () => {
  const clientVideo = { process: '哔哩哔哩', title: '【4K】演唱会全程', hwnd: '104' };
  const config = cfg();

  const fresh = classifyWindow(clientVideo, config);
  assert.equal(fresh.distraction, true);
  assert.equal(fresh.category, 'process');
  assert.equal(fresh.matched, '哔哩哔哩');

  // Configs saved before the client process entry existed lack it in blockedProcesses.
  const legacyConfig = cfg({ blockedProcesses: config.blockedProcesses.filter((item) => item !== '哔哩哔哩') });
  assert.equal(legacyConfig.blockedProcesses.includes('哔哩哔哩'), false);
  const legacy = classifyWindow(clientVideo, legacyConfig);
  assert.equal(legacy.distraction, true);
  assert.equal(legacy.category, 'process');
  assert.equal(legacy.matched, '哔哩哔哩');
  assert.equal(legacy.reason, '娱乐进程「哔哩哔哩」');

  const study = classifyWindow({ process: '哔哩哔哩', title: '【公开课】机器学习 第 3 讲' }, legacyConfig);
  assert.equal(study.distraction, false);
  assert.equal(study.category, 'study');
});

test('FocusEngine: start, pause, resume, completion and stats', () => {
  let now = new Date(2026, 11, 25, 10, 0, 0).getTime();
  const engine = new FocusEngine({ clock: () => now });
  const session = engine.startFocus({ task: '精读 E1 论文', minutes: 25, mode: 'strict' });
  assert.equal(session.task, '精读 E1 论文');
  assert.equal(engine.phase, 'focusing');
  assert.equal(engine.remainingMs(), 25 * 60000);

  now += 10 * 60000;
  assert.equal(engine.remainingMs(), 15 * 60000);
  assert.equal(engine.pause(), true);
  now += 5 * 60000;
  assert.equal(engine.remainingMs(), 15 * 60000, 'paused time does not count down');
  assert.equal(engine.resume(), true);
  now += 15 * 60000 - 1000;
  assert.equal(engine.tick(), null, 'not yet finalised one second before zero');
  now += 1000;
  const done = engine.tick();
  assert.equal(done.type, 'completed');
  assert.equal(engine.phase, 'done');
  assert.equal(engine.lastCompleted.minutes, 25);
  assert.equal(engine.lastCompleted.task, '精读 E1 论文');
  assert.equal(engine.today().focusSeconds, 25 * 60);
  assert.equal(engine.today().completed, 1);
  assert.equal(engine.remainingMs(), 0);

  assert.equal(engine.startBreak(5), true);
  assert.equal(engine.phase, 'break');
  now += 5 * 60000;
  const ended = engine.tick();
  assert.equal(ended.type, 'breakEnded');
  assert.equal(engine.phase, 'idle');
});

test('FocusEngine: abandon records actual time, resets phase and supports persistence round-trip', () => {
  let now = 1000000;
  const engine = new FocusEngine({ clock: () => now });
  engine.startFocus({ task: '写代码', minutes: 50, mode: 'gentle' });
  now += 12 * 60000;
  engine.recordDistraction('warning', true);
  const summary = engine.abandon();
  assert.equal(summary.status, 'abandoned');
  assert.equal(summary.seconds, 12 * 60);
  assert.equal(summary.distractions, 1);
  assert.equal(engine.phase, 'idle');
  assert.equal(engine.today(now).focusSeconds, 12 * 60);
  assert.equal(engine.today(now).abandoned, 1);
  assert.equal(engine.today(now).distractions, 1);

  const restored = new FocusEngine({ data: engine.exportData(), clock: () => now });
  assert.equal(restored.phase, 'idle');
  assert.equal(restored.today(now).focusSeconds, 12 * 60);
});

test('FocusEngine: running focus survives restart with wall-clock accuracy', () => {
  let now = 5000000;
  const engine = new FocusEngine({ clock: () => now });
  engine.startFocus({ task: '复习', minutes: 25, mode: 'strict' });
  now += 5 * 60000;
  const restored = new FocusEngine({ data: engine.exportData(), clock: () => now });
  assert.equal(restored.phase, 'focusing');
  assert.equal(restored.remainingMs(), 20 * 60000);
  now += 20 * 60000;
  assert.equal(restored.tick(now).type, 'completed');
});

function runTimeline({ mode, actions, configOverrides = {}, seconds = 40 }) {
  let now = 100000;
  const engine = new FocusEngine({ clock: () => now });
  const guard = new DistractionGuard();
  const config = cfg({ mode, ...configOverrides });
  engine.startFocus({ task: '测试', minutes: 25, mode });
  const events = [];
  for (let t = 0; t <= seconds; t += 1) {
    now = 100000 + t * 1000;
    const action = [...actions].reverse().find((item) => item.at <= t);
    const win = action ? action.win : QODER;
    if (action && action.simulateShieldDismissAt === t) continue;
    const emitted = guard.evaluate(win, now, {
      phase: engine.phase,
      session: engine.session,
      config,
      monitoringEnabled: true,
      priorEvents: engine.session ? engine.session.distractions : 0,
    });
    for (const event of emitted) {
      engine.recordDistraction(event.type, event.countEvent);
      events.push({ at: t, type: event.type, countEvent: event.countEvent, matched: event.info.matched });
      if (event.type === 'shield') guard.markShieldShown();
    }
  }
  return { events, engine, guard };
}

test('DistractionGuard gentle: warns once per entry, never shields, re-warns after leaving and returning', () => {
  const { events, guard } = runTimeline({
    mode: 'gentle',
    actions: [
      { at: 0, win: BILI },
      { at: 12, win: QODER },
      { at: 20, win: BILI },
    ],
    seconds: 30,
  });
  assert.deepEqual(events.map((e) => [e.at, e.type]), [[4, 'warning'], [24, 'warning']]);
  assert.ok(events.every((e) => e.type !== 'shield'));
  assert.equal(guard.shieldOpen, false);
});

test('DistractionGuard strict: warns at grace, shields if it continues past escalation', () => {
  const { events, engine } = runTimeline({
    mode: 'strict',
    actions: [{ at: 0, win: BILI }],
    seconds: 25,
  });
  assert.deepEqual(events.map((e) => [e.at, e.type, e.countEvent]), [
    [4, 'warning', true],
    [11, 'shield', false],
  ]);
  assert.equal(engine.session.distractions, 1);
  assert.equal(engine.session.shieldCount, 1);
});

test('DistractionGuard strict: leaving before escalation prevents the shield, returning triggers direct shield', () => {
  const { events, engine, guard } = runTimeline({
    mode: 'strict',
    actions: [
      { at: 0, win: BILI },
      { at: 6, win: QODER },
      { at: 20, win: BILI },
    ],
    seconds: 32,
  });
  assert.deepEqual(events.map((e) => [e.at, e.type, e.countEvent]), [
    [4, 'warning', true],
    [24, 'shield', true],
  ]);
  assert.equal(engine.session.distractions, 2);
  assert.equal(engine.session.shieldCount, 1);
  assert.equal(guard.shieldOpen, true);
});

test('DistractionGuard lockdown: shields directly at grace without a warning step', () => {
  const { events } = runTimeline({
    mode: 'lockdown',
    actions: [{ at: 0, win: { process: 'steam', title: 'Steam', hwnd: '9' } }],
    seconds: 10,
  });
  assert.deepEqual(events.map((e) => [e.at, e.type, e.countEvent]), [[4, 'shield', true]]);
});

test('DistractionGuard: brief alt-tab under grace, study breaks and breaks never trigger', () => {
  const short = runTimeline({
    mode: 'lockdown',
    actions: [
      { at: 0, win: BILI },
      { at: 3, win: QODER },
    ],
    seconds: 20,
  });
  assert.equal(short.events.length, 0);

  const studyVideo = runTimeline({
    mode: 'lockdown',
    actions: [{ at: 0, win: STUDY_VIDEO }],
    seconds: 20,
  });
  assert.equal(studyVideo.events.length, 0);

  let now = 1000;
  const engine = new FocusEngine({ clock: () => now });
  const guard = new DistractionGuard();
  engine.startFocus({ task: 't', minutes: 25, mode: 'lockdown' });
  engine.phase = 'break';
  engine.session = null;
  const emitted = guard.evaluate(BILI, now, {
    phase: engine.phase, session: null, config: cfg({ mode: 'lockdown' }), monitoringEnabled: true, priorEvents: 0,
  });
  assert.equal(emitted.length, 0);
});

test('DistractionGuard: shield return cooldown, reset to study clears cooldown, monitor toggle disables triggers', () => {
  let now = 0;
  const guard = new DistractionGuard();
  const engine = new FocusEngine({ clock: () => now });
  const config = cfg({ mode: 'strict' });
  engine.startFocus({ task: 't', minutes: 25, mode: 'strict' });
  engine.recordDistraction('warning', true);
  const ctx = () => ({
    phase: engine.phase,
    session: engine.session,
    config,
    monitoringEnabled: true,
    priorEvents: engine.session.distractions,
  });
  guard.entryKey = 'x';
  guard.entryStart = 0;
  guard.markShieldShown();
  guard.resolveShield(10000, 15000);
  assert.equal(guard.shieldOpen, false);
  // Still in distraction during cooldown -> no event.
  assert.equal(guard.evaluate(BILI, 12000, ctx()).length, 0);
  assert.equal(guard.evaluate(BILI, 26000, ctx()).length, 0);
  // After cooldown expires the grace window starts again (entryStart reset during cooldown).
  const emitted = guard.evaluate(BILI, 31000, ctx());
  assert.equal(emitted.length, 1);
  assert.equal(emitted[0].type, 'shield');

  // Monitoring toggle off suppresses everything.
  const guard2 = new DistractionGuard();
  guard2.entryStart = 0;
  guard2.entryKey = 'y';
  assert.equal(guard2.evaluate(BILI, 100000, { ...ctx(), monitoringEnabled: false }).length, 0);
});

test('stats helpers: local day keys and seven day series', () => {
  const now = new Date(2026, 11, 25, 20, 0, 0).getTime();
  const day = dayKey(now);
  assert.equal(day, '2026-12-25');
  const series = recentDays({ daily: { [day]: { focusSeconds: 1500, completed: 1, abandoned: 0, distractions: 2, sessions: [] } } }, now, 7);
  assert.equal(series.length, 7);
  assert.equal(series[6].key, '2026-12-25');
  assert.equal(series[6].focusSeconds, 1500);
  assert.equal(series[0].focusSeconds, 0);
});
