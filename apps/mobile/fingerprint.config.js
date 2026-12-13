/* global module, require */
const assert = require('node:assert/strict')

function fileHookTransform(source, chunk, isEndOfFile) {
  if (source.type !== 'contents' || source.id !== 'expoConfig') return chunk
  assert(isEndOfFile, 'Expo configuration must arrive as one complete chunk')
  const config = JSON.parse(chunk.toString())
  const headers = config.updates?.requestHeaders
  const channel = headers?.['expo-channel-name']
  // Release routing is not a native ABI change; validation identities stay distinct.
  if (channel === 'alpha' || channel === 'stable') delete headers['expo-channel-name']
  // The Expo config is hashed into every platform's runtime, and the hook cannot see the platform.
  // The Android launcher icon is a native resource only; no JavaScript update depends on it, so it must
  // not change the iOS runtime. Expo still hashes its foreground image for the Android runtime only.
  if (config.android) delete config.android.adaptiveIcon
  return JSON.stringify(config)
}

module.exports = {
  // eas.json only configures EAS cloud builds (Android store profiles); its build env reaches the
  // runtime through the hashed Expo config. iOS binaries are not built from it.
  ignorePaths: ['eas.json'],
  sourceSkips: ['ExpoConfigVersions', 'PackageJsonAndroidAndIosScriptsIfNotContainRun'],
  fileHookTransform,
}
