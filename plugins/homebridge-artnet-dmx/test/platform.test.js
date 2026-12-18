'use strict';
// Smoke test using the real HAP library with a minimal fake Homebridge API.
const assert = require('assert');
const EventEmitter = require('events');
const hap = require('hap-nodejs');
const { ArtNetPlatform } = require('../lib/platform');

class FakePlatformAccessory extends hap.Accessory {
  constructor(name, uuid) {
    super(name, uuid);
    this.context = {};
  }
}

const api = new EventEmitter();
Object.assign(api, {
  hap,
  platformAccessory: FakePlatformAccessory,
  registered: [],
  registerPlatformAccessories(_p, _n, list) { this.registered.push(...list); },
  unregisterPlatformAccessories() {},
  updatePlatformAccessories() {},
});

const log = Object.assign((...a) => console.log(...a), {
  info: () => {}, warn: console.warn, error: console.error, debug: () => {},
});

const platform = new ArtNetPlatform(log, {
  host: '127.0.0.1',
  gamma: 1,
  fadeTime: 0,
  fixtures: [
    { name: 'Strip', type: 'color', address: 1, channelOrder: 'rgbw' },
    { name: 'Lamp', type: 'dimmer', address: 10 },
    { name: 'Kitchen', type: 'cct', address: 20, channelOrder: 'wc' },
    { name: 'Bad', type: 'color', address: 600 },
  ],
}, api);

api.emit('didFinishLaunching');
assert.strictEqual(api.registered.length, 3, 'bad fixture skipped');

const light = (name) => [...platform.lights.values()].find((l) => l.fixture.name === name);

const strip = light('Strip');
Object.assign(strip.state, { on: true, brightness: 100, hue: 0, saturation: 100 });
assert.deepStrictEqual(strip.compute(), { 1: 255, 2: 0, 3: 0, 4: 0 });
strip.state.saturation = 0; // pure white -> white emitter only
assert.deepStrictEqual(strip.compute(), { 1: 0, 2: 0, 3: 0, 4: 255 });
strip.state.on = false;
assert.deepStrictEqual(strip.compute(), { 1: 0, 2: 0, 3: 0, 4: 0 });

const lamp = light('Lamp');
Object.assign(lamp.state, { on: true, brightness: 50 });
assert.deepStrictEqual(lamp.compute(), { 10: 128 });

const kitchen = light('Kitchen');
Object.assign(kitchen.state, { on: true, brightness: 100, colorTemp: 500 });
assert.deepStrictEqual(kitchen.compute(), { 20: 255, 21: 0 });
kitchen.state.colorTemp = 140;
assert.deepStrictEqual(kitchen.compute(), { 20: 0, 21: 255 });

// HomeKit handlers wired up
const svc = lamp.service;
svc.getCharacteristic(hap.Characteristic.Brightness).value; // exists
console.log('platform ok');
for (const l of platform.lights.values()) l.destroy();
platform.engine.stop();
