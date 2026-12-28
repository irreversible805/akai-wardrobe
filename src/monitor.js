'use strict';

const { spawn, spawnSync } = require('child_process');
const readline = require('readline');

class WindowMonitor {
  constructor(helperPath, options = {}) {
    this.helperPath = helperPath;
    this.onWindow = options.onWindow || (() => {});
    this.onStatus = options.onStatus || (() => {});
    this.child = null;
    this.stopped = false;
    this.connected = false;
    this.restartTimer = null;
    this.restartDelay = 1500;
  }

  start() {
    if (this.stopped || this.child) return;
    this.spawnHelper();
  }

  spawnHelper() {
    if (this.stopped) return;
    try {
      this.child = spawn(this.helperPath, [], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (error) {
      console.error('[monitor] spawn failed:', error.message);
      this.scheduleRestart();
      return;
    }

    const rl = readline.createInterface({ input: this.child.stdout, crlfDelay: Infinity });
    rl.on('line', (text) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      try {
        const parsed = JSON.parse(trimmed);
        if (!this.connected) {
          this.connected = true;
          this.onStatus(true);
        }
        this.onWindow({
          hwnd: String(parsed.hwnd || ''),
          pid: Number(parsed.pid) || 0,
          process: String(parsed.process || ''),
          title: String(parsed.title || ''),
        });
      } catch {
        // Ignore malformed helper lines.
      }
    });

    this.child.stderr.on('data', (chunk) => {
      const message = String(chunk).trim();
      if (message) console.error('[monitor] helper stderr:', message);
    });

    this.child.on('error', (error) => {
      console.error('[monitor] helper error:', error.message);
    });

    this.child.on('exit', (code) => {
      this.child = null;
      if (this.connected) {
        this.connected = false;
        this.onStatus(false);
      }
      if (!this.stopped) {
        if (code !== 0) console.error('[monitor] helper exited with code', code);
        this.scheduleRestart();
      }
    });
  }

  scheduleRestart() {
    if (this.stopped || this.restartTimer) return;
    this.restartTimer = setTimeout(() => {
      this.restartTimer = null;
      this.spawnHelper();
    }, this.restartDelay);
  }

  stop() {
    this.stopped = true;
    if (this.restartTimer) {
      clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }
    if (this.child) {
      try { this.child.kill(); } catch { /* ignore */ }
      this.child = null;
    }
    this.connected = false;
  }

  close(hwnd) {
    if (!hwnd) return false;
    try {
      const result = spawnSync(this.helperPath, ['close', String(hwnd)], { windowsHide: true, timeout: 2000, encoding: 'utf8' });
      if (result.status !== 0) return false;
      const parsed = JSON.parse((result.stdout || '').trim() || '{}');
      return parsed.ok === true;
    } catch {
      return false;
    }
  }

  listWindows() {
    try {
      const result = spawnSync(this.helperPath, ['windows'], { windowsHide: true, timeout: 2500, encoding: 'utf8' });
      if (result.status !== 0) return [];
      const parsed = JSON.parse((result.stdout || '').trim() || '{}');
      return Array.isArray(parsed.windows) ? parsed.windows : [];
    } catch {
      return [];
    }
  }
}

module.exports = { WindowMonitor };
