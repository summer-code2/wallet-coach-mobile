// Learn more https://docs.expo.dev/guides/customizing-metro
const { getDefaultConfig } = require('expo/metro-config');

/**
 * Metro, with module evaluation deferred to first use.
 *
 * Without `inlineRequires`, every `import` in a module runs when that module is first evaluated,
 * and the chain `app/_layout → state/session → domain/parse-file` reaches `xlsx` and `codepage`
 * during launch. Those two exist to read an 엑셀 file the user has not picked yet: measured on
 * this machine's Node, evaluating them costs ~725ms (codepage 496ms, xlsx 230ms) — work the app
 * was doing before the first screen appeared, every launch, for a feature most launches never
 * touch. Hermes has no JIT, so on the phone it is not cheaper.
 *
 * With the transform on, Metro rewrites each import to a `require` at its first use site, so the
 * spreadsheet readers load when someone actually opens a spreadsheet. Behaviour is unchanged —
 * the same modules in the same order relative to their use — only the timing moves.
 *
 * Expo's own transform options are kept and only this one field is added, so anything the SDK
 * sets here (and anything it starts setting in a later version) still applies.
 */
const config = getDefaultConfig(__dirname);

const expoTransformOptions = config.transformer.getTransformOptions;

config.transformer.getTransformOptions = async (...args) => {
  const options = expoTransformOptions ? await expoTransformOptions(...args) : {};
  return {
    ...options,
    transform: {
      ...options.transform,
      inlineRequires: true,
    },
  };
};

module.exports = config;
