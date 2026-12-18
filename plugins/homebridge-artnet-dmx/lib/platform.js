'use strict';

const { ArtNetEngine } = require('./artnet');
const { LightAccessory } = require('./lightAccessory');

const PLUGIN_NAME = 'homebridge-artnet-dmx';
const PLATFORM_NAME = 'ArtNetDMX';

const ORDER_RULES = {
  color: { allowed: 'rgbwd', required: 'rgb', default: 'rgb' },
  cct: { allowed: 'wcd', required: 'wc', default: 'wc' },
};

class ArtNetPlatform {
  constructor(log, config, api) {
    this.log = log;
    this.config = config || {};
    this.api = api;
    this.cached = new Map();
    this.lights = new Map();

    this.restoreState = this.config.restoreState !== false;
    this.engine = new ArtNetEngine({
      log,
      port: this.config.port || 6454,
      refreshInterval: this.config.refreshInterval ?? 1000,
      fps: this.config.fps || 40,
    });

    api.on('didFinishLaunching', () => this.discover());
    api.on('shutdown', () => {
      for (const l of this.lights.values()) l.destroy();
      this.engine.stop();
    });
  }

  configureAccessory(accessory) {
    this.cached.set(accessory.UUID, accessory);
  }

  discover() {
    this.engine.start();
    const { hap } = this.api;
    const fixtures = Array.isArray(this.config.fixtures) ? this.config.fixtures : [];
    const seen = new Set();
    const used = new Map(); // "host|universe" -> [{name, from, to}]

    for (const raw of fixtures) {
      let fixture;
      try {
        fixture = this.normalize(raw);
      } catch (err) {
        this.log.error(`Skipping fixture ${raw && raw.name ? `"${raw.name}"` : ''}: ${err.message}`);
        continue;
      }

      const key = `${fixture.host}|${fixture.universe}`;
      const range = Object.values(fixture.channels);
      const entry = { name: fixture.name, from: Math.min(...range), to: Math.max(...range) };
      for (const other of used.get(key) || []) {
        if (entry.from <= other.to && other.from <= entry.to) {
          this.log.warn(`"${fixture.name}" overlaps DMX channels with "${other.name}" in universe ${fixture.universe}`);
        }
      }
      used.set(key, [...(used.get(key) || []), entry]);

      const uuid = hap.uuid.generate(
        `${PLUGIN_NAME}:${fixture.host}:${fixture.universe}:${fixture.address}:${fixture.type}`
      );
      if (seen.has(uuid)) {
        this.log.error(`Skipping "${fixture.name}": duplicate host/universe/address/type`);
        continue;
      }
      seen.add(uuid);

      let accessory = this.cached.get(uuid);
      if (accessory) {
        accessory.displayName = fixture.name;
      } else {
        accessory = new this.api.platformAccessory(fixture.name, uuid);
        this.api.registerPlatformAccessories(PLUGIN_NAME, PLATFORM_NAME, [accessory]);
      }
      this.lights.set(uuid, new LightAccessory(this, accessory, fixture));
      this.log.info(
        `${fixture.name}: ${fixture.type} on ${fixture.host} universe ${fixture.universe}, channels ${entry.from}-${entry.to}`
      );
    }

    const stale = [...this.cached.values()].filter((a) => !seen.has(a.UUID));
    if (stale.length) {
      this.log.info(`Removing ${stale.length} fixture(s) no longer in config`);
      this.api.unregisterPlatformAccessories(PLUGIN_NAME, PLATFORM_NAME, stale);
    }
  }

  normalize(raw) {
    if (!raw || !raw.name) throw new Error('fixture has no name');
    const type = raw.type || 'color';
    if (!['dimmer', 'color', 'cct'].includes(type)) throw new Error(`unknown type "${type}"`);

    const universe = Number.isInteger(raw.universe) ? raw.universe : this.config.universe ?? 0;
    if (!(universe >= 0 && universe <= 32767)) throw new Error('universe must be 0-32767');

    const address = Number(raw.address);
    if (!Number.isInteger(address) || address < 1 || address > 512) {
      throw new Error('address must be a DMX channel from 1 to 512');
    }

    const channels = {};
    if (type === 'dimmer') {
      channels.d = address;
    } else {
      const rules = ORDER_RULES[type];
      const order = String(raw.channelOrder || rules.default).toLowerCase();
      for (let i = 0; i < order.length; i++) {
        const letter = order[i];
        if (!rules.allowed.includes(letter)) {
          throw new Error(`channelOrder "${order}" may only use: ${rules.allowed.split('').join(', ')}`);
        }
        if (letter in channels) throw new Error(`channelOrder "${order}" repeats "${letter}"`);
        channels[letter] = address + i;
      }
      for (const letter of rules.required) {
        if (!(letter in channels)) throw new Error(`channelOrder "${order}" must include "${letter}"`);
      }
      if (address + order.length - 1 > 512) throw new Error('fixture runs past DMX channel 512');
    }

    return {
      name: String(raw.name),
      type,
      host: raw.host || this.config.host || '255.255.255.255',
      universe,
      address,
      channels,
      fadeTime: raw.fadeTime ?? this.config.fadeTime ?? 300,
      gamma: raw.gamma ?? this.config.gamma ?? 1,
    };
  }
}

module.exports = { ArtNetPlatform, PLUGIN_NAME, PLATFORM_NAME };
