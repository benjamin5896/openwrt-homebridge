# homebridge-artnet-dmx

Control DMX fixtures from Apple Home over **Art-Net**. No dependencies; it speaks Art-Net (ArtDmx, UDP 6454) directly.

## Fixture types

| type | HomeKit controls | channels |
|------|------------------|----------|
| `dimmer` | on/off, brightness | 1 |
| `color` | on/off, brightness, hue, saturation | `channelOrder` letters: `r g b` (required), `w` white, `d` master dimmer. e.g. `rgb`, `grb`, `rgbw`, `drgb` |
| `cct` | on/off, brightness, colour temperature | `w` warm, `c` cool (required), `d` master. e.g. `wc`, `cw` |

With a `w` channel, the common part of R/G/B is moved to the white emitter, so desaturated colours use the white LEDs.

## Config

```json
{
  "platform": "ArtNetDMX",
  "name": "Art-Net DMX",
  "host": "192.168.1.50",
  "universe": 0,
  "fadeTime": 300,
  "gamma": 1,
  "fixtures": [
    { "name": "Lounge Strip", "type": "color", "address": 1, "channelOrder": "rgbw" },
    { "name": "Desk Lamp", "type": "dimmer", "address": 10 },
    { "name": "Kitchen", "type": "cct", "address": 20, "channelOrder": "wc", "universe": 1 }
  ]
}
```

- `host`: your node's IP, or a broadcast address such as `192.168.1.255`. Can be set per fixture.
- `universe`: 0-based 15-bit port-address (`Net << 8 | SubNet << 4 | Universe`). Net 0, SubNet 0, Universe 1 is `1`.
- `fadeTime`: ms. `gamma`: 1 is linear; 2.2 is a common choice for LED fixtures.
- `refreshInterval`: the universe is re-sent this often (default 1000 ms) so nodes don't drop to blackout. `0` sends only on change.
- `restoreState`: re-apply the last state on Homebridge start (default `true`).

## Install

```
sudo npm install -g homebridge-artnet-dmx
```
(or, from this folder, `npm link`), then add the platform in the Homebridge UI.

## Notes

- Each (host, universe) pair is its own packet stream, so several nodes work.
- Fixtures that overlap channels in one universe are logged as a warning.
