# Homebridge for OpenWrt (arm_cortex-a7_neon-vfpv4)

Prebuilt Homebridge bundle for OpenWrt 25.12 (musl, ARMv7), built by GitHub Actions and published as a release.

Includes:

- homebridge
- homebridge-config-ui-x
- @nubisco/homebridge-tuya-local-platform
- homebridge-denon-tv
- homebridge-miot
- homebridge-wol
- homebridge-artnet-dmx (Art-Net DMX lighting, source in `plugins/homebridge-artnet-dmx`)

Node on the router must be 24.x (module ABI 137), installed with apk (`node137` and `node-npm`).

## 1. Install the bundle

Download `homebridge-openwrt-armv7.tar.gz` from the latest release.

Do not copy it into `/tmp` on the router, which is a small RAM disk. Stream it from your computer straight into `/usr` instead (replace the IP):

```sh
ssh root@192.168.1.1 "tar -xzf - -C /usr" < homebridge-openwrt-armv7.tar.gz
```

If your browser already decompressed it to a plain `.tar` (Safari does this), drop the `z`:

```sh
ssh root@192.168.1.1 "tar -xf - -C /usr" < homebridge-openwrt-armv7.tar
```

Or, if the file is already on the router in `/usr`:

```sh
cd /usr
tar -xf homebridge-openwrt-armv7.tar
rm homebridge-openwrt-armv7.tar
```

Check it:

```sh
ls -l /usr/bin/homebridge /usr/bin/hb-service
ls /usr/lib/node_modules
```

## 2. Create the config

```sh
mkdir -p /root/.homebridge
cat > /root/.homebridge/config.json <<'EOF'
{
  "bridge": {
    "name": "Homebridge",
    "username": "0E:3A:5C:12:AB:01",
    "port": 51826,
    "pin": "031-45-154"
  },
  "accessories": [],
  "platforms": [
    {
      "name": "Config",
      "platform": "config",
      "port": 8581
    }
  ]
}
EOF
```

## 3. Create the startup script

```sh
cat <<'EOF' > /etc/init.d/homebridge
#!/bin/sh /etc/rc.common

START=99
STOP=15
USE_PROCD=1

start_service() {
    procd_open_instance
    procd_set_param env HOME=/root NODE_OPTIONS="--max-old-space-size=256"
    procd_set_param command /usr/bin/hb-service run -U /root/.homebridge -P /usr/lib/node_modules --allow-root
    procd_set_param respawn 3600 10 5
    procd_set_param stdout 1
    procd_set_param stderr 1
    procd_close_instance
}
EOF
chmod +x /etc/init.d/homebridge
/etc/init.d/homebridge enable
/etc/init.d/homebridge start
```

## 4. Open the UI

Go to `http://<router-ip>:8581`. The default login is `admin` / `admin`. Change it straight away.

Add the bridge in the Home app with the PIN from `config.json`.

## Art-Net DMX lights

The bundle includes `homebridge-artnet-dmx`. Add it to `platforms` in `/root/.homebridge/config.json` (or in the UI's Config tab), then restart:

```json
{
  "platform": "ArtNetDMX",
  "name": "Art-Net DMX",
  "host": "192.168.1.50",
  "universe": 0,
  "fixtures": [
    { "name": "Lounge Strip", "type": "color", "address": 1, "channelOrder": "rgb" }
  ]
}
```

Full options are in `plugins/homebridge-artnet-dmx/README.md`.

## Useful commands

```sh
/etc/init.d/homebridge restart
/etc/init.d/homebridge stop
logread -e homebridge | tail -n 60
ps | grep -i -E 'hb-service|homebridge' | grep -v grep
netstat -ltn | grep -E '8581|51826'
```

Run in the foreground to see errors directly:

```sh
/etc/init.d/homebridge stop
hb-service run -U /root/.homebridge -P /usr/lib/node_modules --allow-root
```

## Keep data across sysupgrade

The bundle in `/usr` is not kept by a firmware upgrade, so extract the latest release again afterwards. To keep your config and HomeKit pairing:

```sh
echo "/root/.homebridge" >> /etc/sysupgrade.conf
```

## Update

Stop Homebridge, remove the old modules, extract the new release, start it again. Your config in `/root/.homebridge` is untouched.

```sh
/etc/init.d/homebridge stop
rm -rf /usr/lib/node_modules/homebridge \
       /usr/lib/node_modules/homebridge-config-ui-x \
       /usr/lib/node_modules/homebridge-denon-tv \
       /usr/lib/node_modules/homebridge-miot \
       /usr/lib/node_modules/homebridge-wol \
       /usr/lib/node_modules/homebridge-artnet-dmx \
       /usr/lib/node_modules/@nubisco
# extract the new tarball into /usr (see step 1)
/etc/init.d/homebridge start
```

## Uninstall

```sh
/etc/init.d/homebridge stop
/etc/init.d/homebridge disable
rm -f /etc/init.d/homebridge /usr/bin/homebridge /usr/bin/hb-service
rm -rf /usr/lib/node_modules/homebridge \
       /usr/lib/node_modules/homebridge-config-ui-x \
       /usr/lib/node_modules/homebridge-denon-tv \
       /usr/lib/node_modules/homebridge-miot \
       /usr/lib/node_modules/homebridge-wol \
       /usr/lib/node_modules/homebridge-artnet-dmx \
       /usr/lib/node_modules/@nubisco
# also removes config and HomeKit pairing:
rm -rf /root/.homebridge
```

Do not delete all of `/usr/lib/node_modules`. The apk-installed `npm` lives in that folder too, and a blanket delete breaks it until you run `apk fix --reinstall node-npm --allow-untrusted`.
