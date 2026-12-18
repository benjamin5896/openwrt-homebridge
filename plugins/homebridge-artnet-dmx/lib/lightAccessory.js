'use strict';

const { hsvToRgb } = require('./color');

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const MIRED_MIN = 140; // ~7000 K (cool)
const MIRED_MAX = 500; // 2000 K (warm)

class LightAccessory {
  constructor(platform, accessory, fixture) {
    this.platform = platform;
    this.accessory = accessory;
    this.fixture = fixture;
    this.timer = null;
    this.persistTimer = null;

    const { Service, Characteristic } = platform.api.hap;

    accessory
      .getService(Service.AccessoryInformation)
      .setCharacteristic(Characteristic.Manufacturer, 'Art-Net DMX')
      .setCharacteristic(Characteristic.Model, `${fixture.type} (${Object.keys(fixture.channels).length} ch)`)
      .setCharacteristic(
        Characteristic.SerialNumber,
        `${fixture.host}/${fixture.universe}/${fixture.address}`
      );

    this.service =
      accessory.getService(Service.Lightbulb) || accessory.addService(Service.Lightbulb, fixture.name);
    this.service.setCharacteristic(Characteristic.Name, fixture.name);

    const saved = accessory.context.state || {};
    this.state = {
      on: platform.restoreState ? !!saved.on : false,
      brightness: saved.brightness ?? 100,
      hue: saved.hue ?? 0,
      saturation: saved.saturation ?? 0,
      colorTemp: saved.colorTemp ?? 250,
    };

    const isColor = fixture.type === 'color';
    const isCct = fixture.type === 'cct';

    this.bind(Characteristic.On, 'on', (v) => {
      const on = !!v;
      if (on && this.state.brightness < 1) this.state.brightness = 100;
      return on;
    });
    this.bind(Characteristic.Brightness, 'brightness', (v) => Number(v));

    if (isColor) {
      this.bind(Characteristic.Hue, 'hue', (v) => Number(v));
      this.bind(Characteristic.Saturation, 'saturation', (v) => Number(v));
    }
    if (isCct) {
      this.service
        .getCharacteristic(Characteristic.ColorTemperature)
        .setProps({ minValue: MIRED_MIN, maxValue: MIRED_MAX });
      this.bind(Characteristic.ColorTemperature, 'colorTemp', (v) => Number(v));
    }
    // A cached accessory may have been a different type before.
    const unwanted = [];
    if (!isColor) unwanted.push(Characteristic.Hue, Characteristic.Saturation);
    if (!isCct) unwanted.push(Characteristic.ColorTemperature);
    for (const c of unwanted) {
      if (this.service.testCharacteristic(c)) {
        this.service.removeCharacteristic(this.service.getCharacteristic(c));
      }
    }

    // Push the (restored) state to the lights right away.
    this.apply();
  }

  bind(characteristic, key, convert) {
    this.service
      .getCharacteristic(characteristic)
      .onGet(() => this.state[key])
      .onSet((value) => {
        this.state[key] = convert(value);
        this.schedule();
      });
  }

  /** Coalesce Hue+Saturation+Brightness updates that arrive back to back. */
  schedule() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.apply(), 15);
  }

  apply() {
    const f = this.fixture;
    const values = this.compute();
    this.platform.engine.universe(f.host, f.universe).set(values, f.fadeTime);
    this.platform.log.debug(
      `${f.name}: ${JSON.stringify(this.state)} -> ${JSON.stringify(values)}`
    );
    this.persist();
  }

  persist() {
    clearTimeout(this.persistTimer);
    this.persistTimer = setTimeout(() => {
      this.accessory.context.state = { ...this.state };
      this.platform.api.updatePlatformAccessories([this.accessory]);
    }, 2000);
  }

  /** Returns { [channel]: 0..255 } for the current HomeKit state. */
  compute() {
    const f = this.fixture;
    const s = this.state;
    const ch = f.channels;
    const out = {};
    const put = (letter, value) => {
      out[ch[letter]] = Math.round(255 * Math.pow(clamp01(value), f.gamma));
    };
    const level = s.on ? clamp01(s.brightness / 100) : 0;
    const hasMaster = 'd' in ch;

    if (f.type === 'dimmer') {
      put('d', level);
    } else if (f.type === 'color') {
      let [r, g, b] = hsvToRgb(s.hue / 360, s.saturation / 100, hasMaster ? 1 : level);
      if ('w' in ch) {
        const w = Math.min(r, g, b); // pull the common part out into the white emitter
        r -= w;
        g -= w;
        b -= w;
        put('w', w);
      }
      put('r', r);
      put('g', g);
      put('b', b);
      if (hasMaster) put('d', level);
    } else {
      // cct: warm/cool crossfade, the dominant side stays at full
      const warmth = clamp01((s.colorTemp - MIRED_MIN) / (MIRED_MAX - MIRED_MIN));
      const scale = hasMaster ? 1 : level;
      put('w', Math.min(1, 2 * warmth) * scale);
      put('c', Math.min(1, 2 * (1 - warmth)) * scale);
      if (hasMaster) put('d', level);
    }
    return out;
  }

  destroy() {
    clearTimeout(this.timer);
    clearTimeout(this.persistTimer);
  }
}

module.exports = { LightAccessory };
