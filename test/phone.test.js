'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const net = require('net');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const {
  PhoneBridge,
  makeToken,
  isValidToken,
  lanHosts,
  buildPairingPayload,
  parsePhoneLine,
  DEFAULT_PAIR_PORT,
} = require('../src/phone-bridge');
const { sanitizeConfig } = require('../src/logic');
const { POOLS } = require('../src/lines');

const tick = (ms = 40) => new Promise((resolve) => setTimeout(resolve, ms));

function openClient(port) {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host: '127.0.0.1', port }, () => {
      let buffer = '';
      const lines = [];
      const waiters = [];
      socket.on('data', (chunk) => {
        buffer += chunk.toString('utf8');
        let idx;
        while ((idx = buffer.indexOf('\n')) >= 0) {
          const line = buffer.slice(0, idx);
          buffer = buffer.slice(idx + 1);
          const waiter = waiters.shift();
          if (waiter) waiter(line);
          else lines.push(line);
        }
      });
      const nextLine = () => {
        if (lines.length) return Promise.resolve(lines.shift());
        return new Promise((res, rej) => {
          waiters.push(res);
          setTimeout(() => rej(new Error('timeout waiting for line')), 1500);
        });
      };
      resolve({ socket, write: (s) => socket.write(s), nextLine, pending: () => lines.slice(), close: () => socket.destroy() });
    });
    socket.on('error', reject);
  });
}

function openRaw(port) {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host: '127.0.0.1', port }, () => {
      const chunks = [];
      const waiters = [];
      const notify = () => {
        while (waiters.length) {
          const done = waiters[0]();
          if (!done) break;
          waiters.shift();
        }
      };
      socket.on('data', (chunk) => {
        chunks.push(chunk);
        notify();
      });
      socket.on('error', () => notify());
      const buf = () => Buffer.concat(chunks);
      const waitFor = (cond, ms = 1500) => new Promise((res, rej) => {
        const hit = cond();
        if (hit) return res(hit);
        const timer = setTimeout(() => rej(new Error('timeout waiting on raw socket')), ms);
        waiters.push(() => {
          const val = cond();
          if (val) {
            clearTimeout(timer);
            res(val);
            return true;
          }
          return false;
        });
      });
      resolve({ socket, write: (s) => socket.write(s), buf, waitFor, close: () => socket.destroy() });
    });
    socket.on('error', reject);
  });
}

test('phone pairing payload: valid token and contract fields', () => {
  const token = makeToken();
  assert.ok(isValidToken(token));
  assert.ok(!isValidToken('short'));
  assert.ok(!isValidToken('ZZZZZZZZZZZZZZZZ'));
  const payload = buildPairingPayload({ hosts: ['192.168.1.8', '10.0.0.2'], port: 51234, token });
  const parsed = JSON.parse(payload);
  assert.equal(parsed.v, 1);
  assert.equal(parsed.t, 'xq-phone');
  assert.deepEqual(parsed.hosts, ['192.168.1.8', '10.0.0.2']);
  assert.equal(parsed.port, 51234);
  assert.equal(parsed.token, token);
});

test('lanHosts: real Wi-Fi beats VM adapters and link-local/loopback are skipped', () => {
  const hosts = lanHosts({
    lo: [{ family: 'IPv4', internal: true, address: '127.0.0.1' }],
    'VMware Network Adapter VMnet1': [{ family: 'IPv4', internal: false, address: '192.168.209.1' }],
    'vEthernet (WSL)': [{ family: 'IPv4', internal: false, address: '172.29.0.1' }],
    WLAN: [{ family: 'IPv4', internal: false, address: '10.20.30.40' }],
    eth: [
      { family: 'IPv6', internal: false, address: 'fe80::1' },
      { family: 'IPv4', internal: false, address: '169.254.10.2' },
      { family: 'IPv4', internal: false, address: '192.168.31.5' },
    ],
  });
  assert.equal(hosts[0], '192.168.31.5');
  assert.equal(hosts[1], '10.20.30.40');
  assert.ok(hosts.indexOf('192.168.31.5') < hosts.indexOf('192.168.209.1'));
  assert.ok(hosts.includes('172.29.0.1'));
  assert.ok(!hosts.includes('127.0.0.1'));
  assert.ok(!hosts.includes('169.254.10.2'));
});

test('parsePhoneLine: tolerates garbage and rejects malformed frames', () => {
  assert.equal(parsePhoneLine('not json'), null);
  assert.equal(parsePhoneLine('[]'), null);
  assert.equal(parsePhoneLine('{"type":"hello"}').type, 'hello');
});

test('phone guard config: defaults, clamping and strict boolean', () => {
  const defaults = sanitizeConfig({});
  assert.equal(defaults.phoneGuardEnabled, false);
  assert.equal(defaults.phoneGuardSeconds, 4);
  const custom = sanitizeConfig({ phoneGuardEnabled: true, phoneGuardSeconds: 12 });
  assert.equal(custom.phoneGuardEnabled, true);
  assert.equal(custom.phoneGuardSeconds, 12);
  assert.equal(sanitizeConfig({ phoneGuardSeconds: 99 }).phoneGuardSeconds, 30);
  assert.equal(sanitizeConfig({ phoneGuardSeconds: 0 }).phoneGuardSeconds, 2);
  assert.equal(sanitizeConfig({ phoneGuardEnabled: 'yes' }).phoneGuardEnabled, false);
});

test('phone line pools exist for lock and admin prompts', () => {
  assert.ok(POOLS.phoneLocked.length >= 5);
  assert.ok(POOLS.phoneNeedAdmin.length >= 2);
});

test('PhoneBridge: handshake, focus push, locked event, need-admin and disconnect', async () => {
  const events = [];
  const bridge = new PhoneBridge({
    token: makeToken(),
    onChange: (kind, payload) => events.push({ kind, payload }),
    host: '127.0.0.1',
    port: 0,
  });
  bridge.start();
  for (let i = 0; i < 100 && !bridge.port; i += 1) await tick(10);
  assert.ok(bridge.port > 0, 'bridge listens on an ephemeral port');
  const snap = bridge.snapshot(['192.168.1.8']);
  assert.equal(snap.connected, false);
  assert.deepEqual(snap.hosts, ['192.168.1.8']);

  const bad = await openClient(bridge.port);
  bad.write(`${JSON.stringify({ type: 'hello', token: 'deadbeefdeadbeefdeadbeef', model: 'X' })}\n`);
  const badAck = JSON.parse(await bad.nextLine());
  assert.equal(badAck.ok, false);
  assert.equal(bridge.isConnected(), false);
  bad.close();

  const sock = await openClient(bridge.port);
  sock.write(`${JSON.stringify({ type: 'hello', token: bridge.token, model: 'ELS-AN00', android: '12' })}\n`);
  assert.deepEqual(JSON.parse(await sock.nextLine()), { type: 'ack', ok: true });
  assert.deepEqual(JSON.parse(await sock.nextLine()), { type: 'state', focusing: false, thresholdMs: 4000 });
  await tick();
  assert.equal(bridge.isConnected(), true);
  assert.equal(bridge.snapshot().device.model, 'ELS-AN00');
  assert.ok(events.some((e) => e.kind === 'connected'));

  bridge.setFocus(true, 4000);
  assert.deepEqual(JSON.parse(await sock.nextLine()), { type: 'state', focusing: true, thresholdMs: 4000 });
  bridge.setFocus(true, 4000);
  bridge.setFocus(true, 6000);
  assert.deepEqual(JSON.parse(await sock.nextLine()), { type: 'state', focusing: true, thresholdMs: 6000 });

  sock.write(`${JSON.stringify({ type: 'locked', at: 123 })}\n`);
  await tick();
  assert.ok(events.some((e) => e.kind === 'locked'));
  assert.ok(bridge.snapshot().lastLockedAt > 0);

  sock.write(`${JSON.stringify({ type: 'need-admin' })}\n`);
  await tick();
  assert.equal(bridge.snapshot().needAdmin, true);
  assert.ok(events.some((e) => e.kind === 'need-admin'));

  sock.close();
  await tick(60);
  assert.equal(bridge.isConnected(), false);
  assert.ok(events.some((e) => e.kind === 'disconnected'));

  bridge.stop();
  assert.equal(bridge.port, 0);
});

test('PhoneBridge: prefers the fixed pairing port so bindings survive a PC restart, falls back when busy', async () => {
  assert.equal(DEFAULT_PAIR_PORT, 48173);
  const probe = new PhoneBridge({ token: makeToken(), host: '127.0.0.1', port: 0 });
  probe.start();
  for (let i = 0; i < 100 && !probe.port; i += 1) await tick(10);
  const wanted = probe.port;
  probe.stop();
  await tick(30);

  const first = new PhoneBridge({ token: makeToken(), host: '127.0.0.1', port: wanted });
  first.start();
  for (let i = 0; i < 100 && !first.port; i += 1) await tick(10);
  assert.equal(first.port, wanted);

  const second = new PhoneBridge({ token: makeToken(), host: '127.0.0.1', port: wanted });
  second.start();
  for (let i = 0; i < 100 && !second.port; i += 1) await tick(10);
  assert.ok(second.port > 0 && second.port !== wanted, 'busy preferred port falls back to an ephemeral one');
  assert.equal(second.error, '');
  first.stop();
  second.stop();
});

test('PhoneBridge: rotating the token drops the bound phone', async () => {
  const events = [];
  const bridge = new PhoneBridge({ token: makeToken(), onChange: (kind) => events.push(kind), host: '127.0.0.1', port: 0 });
  bridge.start();
  for (let i = 0; i < 100 && !bridge.port; i += 1) await tick(10);
  const sock = await openClient(bridge.port);
  sock.write(`${JSON.stringify({ type: 'hello', token: bridge.token, model: 'ELS-AN00' })}\n`);
  await sock.nextLine();
  await sock.nextLine();
  assert.equal(bridge.isConnected(), true);
  const oldToken = bridge.token;
  bridge.setToken(makeToken());
  await tick(60);
  assert.notEqual(bridge.token, oldToken);
  assert.equal(bridge.isConnected(), false);
  const again = await openClient(bridge.port);
  again.write(`${JSON.stringify({ type: 'hello', token: oldToken, model: 'ELS-AN00' })}\n`);
  const ack = JSON.parse(await again.nextLine());
  assert.equal(ack.ok, false);
  again.close();
  bridge.stop();
});

test('PhoneBridge: older phone app is offered the PC apk, downloads it, current version is left alone', async () => {
  const payload = Buffer.alloc(200000);
  for (let i = 0; i < payload.length; i += 1) payload[i] = (i * 31 + 7) & 0xff;
  const sha256 = crypto.createHash('sha256').update(payload).digest('hex');
  const apkPath = path.join(os.tmpdir(), `xq-apk-test-${process.pid}.apk`);
  fs.writeFileSync(apkPath, payload);
  const apk = { path: apkPath, versionCode: 2, versionName: '1.1', size: payload.length, sha256 };
  const bridge = new PhoneBridge({ token: makeToken(), host: '127.0.0.1', port: 0, apk });
  bridge.start();
  for (let i = 0; i < 100 && !bridge.port; i += 1) await tick(10);
  try {
    assert.deepEqual(bridge.snapshot(['192.168.1.8']).appVersion, { versionCode: 2, versionName: '1.1' });

    const oldPhone = await openClient(bridge.port);
    oldPhone.write(`${JSON.stringify({ type: 'hello', token: bridge.token, model: 'ELS-AN00', android: '12', version: 1, versionName: '1.0' })}\n`);
    assert.deepEqual(JSON.parse(await oldPhone.nextLine()), { type: 'ack', ok: true });
    assert.equal(JSON.parse(await oldPhone.nextLine()).type, 'state');
    const update = JSON.parse(await oldPhone.nextLine());
    assert.deepEqual(update, { type: 'update', versionCode: 2, versionName: '1.1', size: payload.length, sha256 });
    assert.equal(bridge.snapshot().device.versionCode, 1);
    assert.equal(bridge.snapshot().device.versionName, '1.0');

    const raw = await openRaw(bridge.port);
    raw.write(`xqapk ${bridge.token}\n`);
    const header = await raw.waitFor(() => {
      const b = raw.buf();
      const idx = b.indexOf(10);
      return idx >= 0 ? b.slice(0, idx).toString('utf8') : null;
    });
    assert.equal(header, `xqapk ${payload.length}`);
    const body = await raw.waitFor(() => {
      const b = raw.buf();
      const idx = b.indexOf(10);
      return b.length - idx - 1 >= payload.length ? b.slice(idx + 1, idx + 1 + payload.length) : null;
    });
    assert.ok(body.equals(payload), 'streamed apk bytes match the file on disk');
    raw.close();

    const thief = await openRaw(bridge.port);
    thief.write('xqapk deadbeefdeadbeefdeadbeef\n');
    const denied = await thief.waitFor(() => {
      const b = thief.buf();
      const idx = b.indexOf(10);
      return idx >= 0 ? b.slice(0, idx).toString('utf8') : null;
    });
    assert.equal(denied, 'xqapk err');
    thief.close();
    oldPhone.close();
    await tick(60);

    const newPhone = await openClient(bridge.port);
    newPhone.write(`${JSON.stringify({ type: 'hello', token: bridge.token, model: 'ELS-AN00', version: 2, versionName: '1.1' })}\n`);
    assert.deepEqual(JSON.parse(await newPhone.nextLine()), { type: 'ack', ok: true });
    assert.equal(JSON.parse(await newPhone.nextLine()).type, 'state');
    await tick(80);
    assert.equal(newPhone.pending().length, 0, 'up-to-date phone gets no update offer');
    newPhone.close();
  } finally {
    bridge.stop();
    await tick(30);
    fs.rmSync(apkPath, { force: true });
  }
});

test('PhoneBridge: apk without the paired token is refused', async () => {
  const payload = Buffer.from('not-really-an-apk-but-fine');
  const sha256 = crypto.createHash('sha256').update(payload).digest('hex');
  const apkPath = path.join(os.tmpdir(), `xq-apk-deny-${process.pid}.apk`);
  fs.writeFileSync(apkPath, payload);
  const bridge = new PhoneBridge({
    token: makeToken(),
    host: '127.0.0.1',
    port: 0,
    apk: { path: apkPath, versionCode: 2, versionName: '1.1', size: payload.length, sha256 },
  });
  bridge.start();
  for (let i = 0; i < 100 && !bridge.port; i += 1) await tick(10);
  try {
    const raw = await openRaw(bridge.port);
    raw.write('xqapk 0123456789abcdef0123456789abcdef\n');
    const line = await raw.waitFor(() => {
      const b = raw.buf();
      const idx = b.indexOf(10);
      return idx >= 0 ? b.slice(0, idx).toString('utf8') : null;
    });
    assert.equal(line, 'xqapk err');
    raw.close();
  } finally {
    bridge.stop();
    await tick(30);
    fs.rmSync(apkPath, { force: true });
  }
});
