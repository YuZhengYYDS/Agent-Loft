const { buildMacNativeAddon } = require('./build-macos-native-addon.cjs')

const SHIPIT_SCHEDULING_ADDON = 'agent_loft_shipit_scheduling.node'

function buildMacShipItScheduling(resourcesDir, arch) {
  return buildMacNativeAddon(
    resourcesDir,
    arch,
    'macos-shipit-scheduling',
    'orca_shipit_scheduling.node',
    SHIPIT_SCHEDULING_ADDON
  )
}

module.exports = { buildMacShipItScheduling, SHIPIT_SCHEDULING_ADDON }
