// Configuration Metro (le "bundler" qui assemble l'app).
// Le SDK Claude (@anthropic-ai/sdk) a une dépendance circulaire dans sa version ESM
// qui plante au démarrage sous Metro : on force sa version CommonJS.
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
const upstreamResolve = config.resolver.resolveRequest;

config.resolver.resolveRequest = (context, moduleName, platform) => {
  const resolve = upstreamResolve ?? context.resolveRequest;
  if (moduleName.startsWith('@anthropic-ai/sdk')) {
    return resolve({ ...context, unstable_conditionNames: ['require', 'react-native'] }, moduleName, platform);
  }
  return resolve(context, moduleName, platform);
};

module.exports = config;
