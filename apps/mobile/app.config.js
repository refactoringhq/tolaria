/* global module, process, require */
const { withSentry } = require('@sentry/react-native/expo')
const { easProjectId, updateConfiguration } = require('./updates.config.js')

module.exports = ({ config }) => withSentry({
  ...config,
  owner: 'refactoring',
  runtimeVersion: { policy: 'fingerprint' },
  updates: updateConfiguration(updateProfile(process.env.TOLARIA_BUILD_PROFILE), process.env.TOLARIA_UPDATE_CHANNEL),
  plugins: [...(config.plugins || []), ['expo-build-properties', buildProperties()]],
  ios: iosBuildConfiguration(config.ios),
  android: androidBuildConfiguration(config.android),
  extra: {
    ...config.extra,
    eas: { ...config.extra?.eas, projectId: easProjectId },
    // Only public ingestion credentials belong in the application manifest.
    telemetry: {
      sentryDsn: process.env.EXPO_PUBLIC_SENTRY_DSN || process.env.VITE_SENTRY_DSN || '',
      posthogKey: process.env.EXPO_PUBLIC_POSTHOG_KEY || process.env.VITE_POSTHOG_KEY || '',
      posthogHost: process.env.EXPO_PUBLIC_POSTHOG_HOST || process.env.VITE_POSTHOG_HOST || 'https://us.i.posthog.com',
    },
  },
}, { organization: process.env.SENTRY_ORG, project: process.env.SENTRY_PROJECT })

// Android store profiles (eas.json) build Android only, so they keep the iOS config unchanged.
const ANDROID_RELEASE_PROFILES = ['android-preview', 'android-production']

// Android release builds follow the iOS release channels (alpha, stable). The mapping lives here because
// updates.config.js is hashed into every platform's runtime fingerprint, and the iOS runtime must not move.
const ANDROID_UPDATE_PROFILES = { 'android-preview': 'testflight', 'android-production': 'production' }

function updateProfile(profile) {
  return ANDROID_UPDATE_PROFILES[profile] ?? profile
}

// Plugin options are part of every platform's runtime fingerprint, so Android-only options stay on the
// Android store profiles; otherwise they would change the iOS runtime without any iOS native change.
function buildProperties() {
  const properties = { ios: { enableSceneSupport: true } }
  if (!ANDROID_RELEASE_PROFILES.includes(process.env.TOLARIA_BUILD_PROFILE)) return properties
  // Bundled starter-vault PNGs are checksummed after copy; crunching re-encodes them on Android release builds.
  return { ...properties, android: { enablePngCrunchInReleaseBuilds: false } }
}

function iosBuildConfiguration(ios) {
  const profile = process.env.TOLARIA_BUILD_PROFILE
  if (profile === undefined || profile === 'development' || ANDROID_RELEASE_PROFILES.includes(profile)) return ios
  if (profile === 'ota-validation') return { ...ios, bundleIdentifier: 'md.tolaria.mobile.ota-validation' }
  const distribution = { testflight: 'testflight', production: 'store' }[profile]
  if (!distribution) {
    throw new Error('TOLARIA_BUILD_PROFILE must be development, testflight, production or ota-validation')
  }
  requireEnvironmentValue('EXPO_PUBLIC_DISTRIBUTION', distribution)
  requireEnvironmentValue('EXPO_PUBLIC_RELEASE_CHANNEL', profile === 'testflight' ? 'alpha' : 'stable')
  return {
    ...ios,
    bundleIdentifier: 'md.tolaria.mobile',
    appleTeamId: 'D84V3C272P',
    buildNumber: testFlightBuildNumber(),
  }
}

function androidBuildConfiguration(android) {
  const profile = process.env.TOLARIA_BUILD_PROFILE
  if (profile === 'ota-validation') return { ...android, package: 'md.tolaria.mobile.ota_validation' }
  if (!ANDROID_RELEASE_PROFILES.includes(profile)) return android
  // versionCode is not set here: EAS keeps it remotely and auto-increments it per build (eas.json).
  return {
    ...android,
    package: 'md.tolaria.mobile',
    // Google Play review flags "draw over other apps"; Tolaria does not use it.
    blockedPermissions: [...(android?.blockedPermissions || []), 'android.permission.SYSTEM_ALERT_WINDOW'],
  }
}

function testFlightBuildNumber() {
  const number = process.env.TOLARIA_IOS_BUILD_NUMBER || ''
  if (!/^[1-9][0-9]{0,3}$/.test(number)) {
    throw new Error('TOLARIA_IOS_BUILD_NUMBER must be an integer from 1 to 9999')
  }
  return number
}

function requireEnvironmentValue(key, expected) {
  if (process.env[key] !== expected) {
    throw new Error(`${key} must be ${expected} for the TestFlight profile`)
  }
}
