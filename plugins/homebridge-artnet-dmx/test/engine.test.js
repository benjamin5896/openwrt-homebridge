'use strict';
const assert = require('assert');
const dgram = require('dgram');
const { ArtNetEngine } = require('../lib/artnet');

const rx = dgram.createSocket('udp4');
rx.bind(0, '127.0.0.1', () => {
  const port = rx.address().port;
  const engine = new ArtNetEngine({ port, refreshInterval: 0, fps: 40, log: console });
  engine.start();
  const u = engine.universe('127.0.0.1', 0x0123); // net 1, subuni 0x23

  rx.once('message', (msg) => {
    assert.strictEqual(msg.length, 530);
    assert.strictEqual(msg.toString('latin1', 0, 8), 'Art-Net\0');
    assert.strictEqual(msg.readUInt16LE(8), 0x5000);
    assert.strictEqual(msg[11], 14);
    assert.strictEqual(msg[12], 1); // sequence
    assert.strictEqual(msg[14], 0x23);
    assert.strictEqual(msg[15], 0x01);
    assert.strictEqual(msg.readUInt16BE(16), 512);
    assert.strictEqual(msg[18], 255);
    assert.strictEqual(msg[19], 128);
    assert.strictEqual(msg[20], 0);

    // fade check: channel 3 fades 0 -> 200 over 200 ms; we should see the end value
    u.set({ 3: 200 }, 200);
    let last = 0;
    const onMsg = (m) => (last = m[20]);
    rx.on('message', onMsg);
    setTimeout(() => {
      assert.strictEqual(last, 200);
      console.log('engine ok');
      engine.stop();
      rx.close();
    }, 500);
  });
  u.set({ 1: 255, 2: 128 }, 0);
});
