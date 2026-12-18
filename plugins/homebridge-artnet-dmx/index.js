'use strict';

const { ArtNetPlatform, PLATFORM_NAME } = require('./lib/platform');

module.exports = (api) => {
  api.registerPlatform(PLATFORM_NAME, ArtNetPlatform);
};
