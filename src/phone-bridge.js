'use strict';

// 手机专注监督的电脑端配对服务：设置里打开开关后监听一个本机端口，
// 手机 App 扫二维码拿到 {hosts, port, token} 后连上来；专注时把状态推给手机，
// 手机解锁亮屏超过阈值会自行息屏，并把 locked 事件回传，让阿楷 说一句。

const net = require('net');
const os = require('os');
const crypto = require('crypto');
const fs = require('fs');

const TOKEN_RE = /^[a-f0-9]{16,64}$/;
const DEFAULT_THRESHOLD_MS = 4000;
const DEFAULT_PAIR_PORT = 48173;
const MAX_LINE = 8192;

function makeToken() {
  return crypto.randomBytes(12).toString('hex');
}

function isValidToken(token) {
  return typeof token === 'string' && TOKEN_RE.test(token);
}

function isPrivateV4(ip) {
  return /^192\.168\./.test(ip) || /^10\./.test(ip) || /^172\.(1[6-9]|2\d|3[01])\./.test(ip);
}

// VM / WSL / VPN adapters often own 192.168.x addresses; the phone can't reach those,
// so real Wi-Fi/Ethernet adapters must come first in the pairing payload.
const VIRTUAL_ADAPTER_RE = /vmware|vmnet|virtualbox|vbox|hyper-v|vethernet|wsl|docker|loopback|tap|tun|tailscale|zerotier|wireguard|clash|mihomo|npcap|radmin|bluetooth|蓝牙/i;

function lanHosts(interfaces = os.networkInterfaces()) {
  const real = [];
  const virtual = [];
  const others = [];
  for (const [name, list] of Object.entries(interfaces || {})) {
    const isVirtual = VIRTUAL_ADAPTER_RE.test(String(name || ''));
    for (const item of list || []) {
      if (!item || item.internal) continue;
      if (item.family !== 'IPv4' && item.family !== 4) continue;
      const ip = String(item.address || '');
      if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(ip) || ip.startsWith('169.254.') || ip === '0.0.0.0') continue;
      if (!isPrivateV4(ip)) others.push(ip);
      else if (isVirtual) virtual.push(ip);
      else real.push(ip);
    }
  }
  const rank = (ip) => (ip.startsWith('192.168.') ? 0 : ip.startsWith('10.') ? 1 : 2);
  const byRank = (a, b) => rank(a) - rank(b);
  real.sort(byRank);
  virtual.sort(byRank);
  return [...new Set([...real, ...virtual, ...others])].slice(0, 6);
}

function buildPairingPayload({ hosts, port, token }) {
  return JSON.stringify({ v: 1, t: 'xq-phone', hosts, port, token });
}

function parsePhoneLine(line) {
  const text = String(line || '').trim();
  if (!text || text.length > MAX_LINE) return null;
  let msg;
  try {
    msg = JSON.parse(text);
  } catch {
    return null;
  }
  if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') return null;
  return msg;
}

// 手机端自动更新用的安装包描述：电脑端在 hello 握手后告诉旧版手机有新版，
// 手机再用单独的明文连接发 `xqapk <token>` 把安装包拿回去。
function normalizeApk(apk) {
  if (!apk || typeof apk !== 'object') return null;
  const path = typeof apk.path === 'string' ? apk.path : '';
  const versionCode = Number(apk.versionCode) || 0;
  const size = Number(apk.size) || 0;
  const sha256 = typeof apk.sha256 === 'string' ? apk.sha256.toLowerCase() : '';
  if (!path || versionCode <= 0 || size <= 0 || !/^[a-f0-9]{64}$/.test(sha256)) return null;
  return {
    path,
    versionCode,
    versionName: String(apk.versionName || ''),
    size,
    sha256,
  };
}

class PhoneBridge {
  constructor({ token, onChange = () => {}, host = '0.0.0.0', port = DEFAULT_PAIR_PORT, apk = null } = {}) {
    this.token = isValidToken(token) ? token : makeToken();
    this.onChange = typeof onChange === 'function' ? onChange : () => {};
    this.host = host || '0.0.0.0';
    this.preferredPort = Number(port) > 0 ? Number(port) : 0;
    this.apk = normalizeApk(apk);
    this.server = null;
    this._starting = false;
    this.port = 0;
    this.error = '';
    this.socket = null;
    this.device = null;
    this.focusing = false;
    this.thresholdMs = DEFAULT_THRESHOLD_MS;
    this.needAdmin = false;
    this.lastLockedAt = 0;
  }

  setToken(token) {
    if (!isValidToken(token) || token === this.token) return;
    this.token = token;
    this.dropClient();
  }

  start(port = this.preferredPort) {
    if (this.server || this._starting) return;
    this._starting = true;
    this.error = '';
    const server = net.createServer((socket) => this.handleSocket(socket));
    this.server = server;
    let triedFallback = false;
    server.on('error', (err) => {
      this._starting = false;
      if (err && err.code === 'EADDRINUSE' && port && !triedFallback) {
        // A fixed port keeps the phone's stored binding alive across PC restarts;
        // if something else grabbed it, fall back to any free port (QR shows the real one).
        triedFallback = true;
        if (this.server === server) this.server = null;
        try { server.close(); } catch { /* ignore */ }
        this.start(0);
        return;
      }
      if (this.server === server) this.server = null;
      this.error = err && err.message ? err.message : 'listen-failed';
      this.port = 0;
      this.onChange('error', { message: this.error });
    });
    server.listen(port || 0, this.host, () => {
      if (this.server !== server) return;
      this._starting = false;
      const addr = server.address();
      this.port = addr && typeof addr === 'object' ? addr.port : 0;
      this.error = '';
      this.onChange('listening', { port: this.port });
    });
  }

  stop() {
    this.dropClient();
    if (this.server) {
      try {
        this.server.close();
      } catch { /* ignore */ }
      this.server = null;
    }
    this._starting = false;
    this.port = 0;
    this.error = '';
  }

  dropClient() {
    const sock = this.socket;
    this.socket = null;
    this.device = null;
    this.needAdmin = false;
    if (sock) {
      try {
        sock.destroy();
      } catch { /* ignore */ }
    }
  }

  handleSocket(socket) {
    socket.setNoDelay(true);
    let buffer = '';
    let authorized = false;
    let jsonMode = false;
    let apkMode = false;
    const write = (obj) => {
      if (socket.destroyed || !socket.writable) return;
      try {
        socket.write(JSON.stringify(obj) + '\n');
      } catch { /* ignore */ }
    };

    socket.on('data', (chunk) => {
      if (apkMode) return;
      buffer += chunk.toString('utf8');
      if (!jsonMode) {
        const first = buffer.charAt(0);
        if (first === 'x') {
          if (buffer.length < 6) return;
          if (buffer.startsWith('xqapk ')) {
            apkMode = true;
            this.serveApk(socket, buffer.slice(6).trim());
            return;
          }
          socket.destroy();
          return;
        }
        jsonMode = true;
      }
      if (buffer.length > MAX_LINE * 4) {
        socket.destroy();
        return;
      }
      let idx;
      while ((idx = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, idx);
        buffer = buffer.slice(idx + 1);
        const msg = parsePhoneLine(line);
        if (!msg) continue;
        if (!authorized) {
          if (msg.type !== 'hello') {
            write({ type: 'ack', ok: false, error: 'hello-required' });
            socket.end();
            return;
          }
          if (msg.token !== this.token) {
            write({ type: 'ack', ok: false, error: 'bad-token' });
            socket.end();
            return;
          }
          authorized = true;
          if (this.socket && this.socket !== socket) {
            try {
              this.socket.destroy();
            } catch { /* ignore */ }
          }
          this.socket = socket;
          this.device = {
            model: String(msg.model || '').slice(0, 40),
            android: String(msg.android || '').slice(0, 20),
            versionCode: Number(msg.version) || 0,
            versionName: String(msg.versionName || '').slice(0, 12),
          };
          this.needAdmin = false;
          write({ type: 'ack', ok: true });
          write(this.stateMessage());
          if (this.apk && this.device.versionCode < this.apk.versionCode) {
            write({
              type: 'update',
              versionCode: this.apk.versionCode,
              versionName: this.apk.versionName,
              size: this.apk.size,
              sha256: this.apk.sha256,
            });
          }
          this.onChange('connected', { ...this.device });
          continue;
        }
        if (msg.type === 'locked') {
          this.lastLockedAt = Date.now();
          this.onChange('locked', { at: this.lastLockedAt });
        } else if (msg.type === 'need-admin') {
          if (!this.needAdmin) {
            this.needAdmin = true;
            this.onChange('need-admin', {});
          }
        }
      }
    });

    const cleanup = () => {
      if (this.socket !== socket) return;
      const wasAuthorized = authorized;
      this.socket = null;
      this.device = null;
      this.needAdmin = false;
      if (wasAuthorized) this.onChange('disconnected', {});
    };
    socket.on('close', cleanup);
    socket.on('error', cleanup);
  }

  serveApk(socket, token) {
    const apk = this.apk;
    if (!apk || token !== this.token) {
      try { socket.end('xqapk err\n'); } catch { /* ignore */ }
      return;
    }
    try {
      socket.write(`xqapk ${apk.size}\n`);
      const stream = fs.createReadStream(apk.path);
      stream.on('error', () => {
        try { socket.destroy(); } catch { /* ignore */ }
      });
      socket.on('close', () => stream.destroy());
      socket.on('error', () => stream.destroy());
      stream.pipe(socket);
    } catch {
      try { socket.destroy(); } catch { /* ignore */ }
    }
  }

  stateMessage() {
    return { type: 'state', focusing: Boolean(this.focusing), thresholdMs: this.thresholdMs };
  }

  isConnected() {
    return Boolean(this.socket && !this.socket.destroyed);
  }

  setFocus(focusing, thresholdMs = DEFAULT_THRESHOLD_MS) {
    const nextFocus = Boolean(focusing);
    const seconds = Number(thresholdMs) || DEFAULT_THRESHOLD_MS;
    const nextThreshold = Math.round(Math.min(60000, Math.max(1000, seconds)));
    if (nextFocus === this.focusing && nextThreshold === this.thresholdMs) return;
    this.focusing = nextFocus;
    this.thresholdMs = nextThreshold;
    if (this.isConnected()) {
      try {
        this.socket.write(JSON.stringify(this.stateMessage()) + '\n');
      } catch { /* ignore */ }
    }
  }

  snapshot(hosts) {
    return {
      connected: this.isConnected(),
      device: this.device ? { ...this.device } : null,
      appVersion: this.apk ? { versionCode: this.apk.versionCode, versionName: this.apk.versionName } : null,
      focusing: this.focusing,
      thresholdMs: this.thresholdMs,
      needAdmin: this.needAdmin,
      lastLockedAt: this.lastLockedAt,
      hosts: Array.isArray(hosts) ? hosts : lanHosts(),
      port: this.port,
      error: this.error,
    };
  }
}

module.exports = {
  PhoneBridge,
  makeToken,
  isValidToken,
  lanHosts,
  buildPairingPayload,
  parsePhoneLine,
  DEFAULT_THRESHOLD_MS,
  DEFAULT_PAIR_PORT,
};
