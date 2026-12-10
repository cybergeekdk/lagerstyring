// Slår "User Script Sandboxing" fra i Xcode-projektet, som prebuild laver.
// Ellers fejler byggetrinnet "Bundle React Native code and images" med EPERM
// i nyere Xcode-versioner.
const { withXcodeProject } = require('expo/config-plugins');

module.exports = function withNoUserScriptSandboxing(config) {
  return withXcodeProject(config, (config) => {
    const konfigurationer = config.modResults.pbxXCBuildConfigurationSection();
    for (const noegle of Object.keys(konfigurationer)) {
      const k = konfigurationer[noegle];
      if (typeof k === 'object' && k.buildSettings) {
        k.buildSettings.ENABLE_USER_SCRIPT_SANDBOXING = 'NO';
      }
    }
    return config;
  });
};
