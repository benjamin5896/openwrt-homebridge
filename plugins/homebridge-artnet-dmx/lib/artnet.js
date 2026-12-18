'use strict';

const dgram = require('dgram');

const HEADER = Buffer.from('Art-Net\0', 'latin1');
const OP_DMX = 0x5000;
const DMX_SLOTS = 512;

/** One Art-Net port-address (15 bit) on one destination host. */
class Universe {
  constructor(host, universe) {
    this.host = host;
    this.universe = universe;
    this.current = new Float64Array(DMX_SLOTS);
    this.fades = new Map(); // zero-based channel index -> fade
    this.dirty = true;
    this.lastSent = 0;
    this.sequence = 0;
  }

  /**
   * @param {Object<number, number>} values  1-based channel -> 0..255
   * @param {number} duration fade time in ms (0 = instant)
   */
  set(values, duration = 0) {
    const now = Date.now();
    for (const [chStr, raw] of Object.entries(values)) {
      const idx = Number(chStr) - 1;
      if (!(idx >= 0 && idx < DMX_SLOTS)) continue;
      const to = Math.min(255, Math.max(0, Number(raw) || 0));
      if (duration > 0 && this.current[idx] !== to) {
        this.fades.set(idx, { from: this.current[idx], to, start: now, duration });
      } else {
        this.fades.delete(idx);
        this.current[idx] = to;
      }
    }
    this.dirty = true;
  }

  /** Advance running fades; returns true if any were running. */
  step(now) {
    if (this.fades.size === 0) return false;
    for (const [idx, f] of this.fades) {
      const t = (now - f.start) / f.duration;
      if (t >= 1) {
        this.current[idx] = f.to;
        this.fades.delete(idx);
      } else {
        this.current[idx] = f.from + (f.to - f.from) * t;
      }
    }
    return true;
  }

  packet() {
    this.sequence = (this.sequence % 255) + 1; // 0 means "sequencing disabled"
    const buf = Buffer.alloc(18 + DMX_SLOTS);
    HEADER.copy(buf, 0);
    buf.writeUInt16LE(OP_DMX, 8);
    buf.writeUInt8(0, 10); // protocol version hi
    buf.writeUInt8(14, 11); // protocol version lo
    buf.writeUInt8(this.sequence, 12);
    buf.writeUInt8(0, 13); // physical
    buf.writeUInt8(this.universe & 0xff, 14); // SubUni
    buf.writeUInt8((this.universe >> 8) & 0x7f, 15); // Net
    buf.writeUInt16BE(DMX_SLOTS, 16);
    for (let i = 0; i < DMX_SLOTS; i++) buf[18 + i] = Math.round(this.current[i]);
    return buf;
  }
}

class ArtNetEngine {
  constructor(opts = {}) {
    this.log = opts.log || console;
    this.port = opts.port || 6454;
    this.fps = Math.min(44, Math.max(1, opts.fps || 40));
    this.refreshInterval = opts.refreshInterval ?? 1000; // ms, 0 = only send on change
    this.universes = new Map();
    this.socket = null;
    this.timer = null;
  }

  universe(host, universe) {
    const key = `${host}|${universe}`;
    let u = this.universes.get(key);
    if (!u) {
      u = new Universe(host, universe);
      this.universes.set(key, u);
    }
    return u;
  }

  start() {
    if (this.socket) return;
    const socket = dgram.createSocket({ type: 'udp4', reuseAddr: true });
    socket.on('error', (err) => this.log.error(`Art-Net socket error: ${err.message}`));
    socket.bind(0, () => {
      try {
        socket.setBroadcast(true);
      } catch (err) {
        this.log.warn(`Could not enable broadcast: ${err.message}`);
      }
    });
    this.socket = socket;
    this.timer = setInterval(() => this.tick(), Math.round(1000 / this.fps));
  }

  tick() {
    const now = Date.now();
    for (const u of this.universes.values()) {
      const animating = u.step(now);
      const refresh = this.refreshInterval > 0 && now - u.lastSent >= this.refreshInterval;
      if (animating || u.dirty || refresh) this.send(u, now);
    }
  }

  send(u, now = Date.now()) {
    u.dirty = false;
    u.lastSent = now;
    if (!this.socket) return;
    this.socket.send(u.packet(), this.port, u.host, (err) => {
      if (err) this.log.debug(`Art-Net send to ${u.host} failed: ${err.message}`);
    });
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    if (this.socket) {
      try {
        this.socket.close();
      } catch (_) {
        /* already closed */
      }
    }
    this.socket = null;
  }
}

module.exports = { ArtNetEngine, Universe, DMX_SLOTS };
