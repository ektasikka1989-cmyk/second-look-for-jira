'use strict';
// The page tests compile the UI with esbuild. Use the project's own copy if it has one; otherwise those tests are skipped, not failed.
const esbuild = (() => {
  if (process.env.SL_NO_ESBUILD) return null;
  for (const p of ['esbuild']) { // (v39) a devDependency now, so a clean install runs the UI checks
    try { return require(p); } catch (e) { /* try the next */ }
  }
  return null;
})();
const skip = (name) => {
  console.log(`SKIP ${name}: these UI checks need esbuild, which this computer doesn't have. They don't affect the app. To run them: npm install --no-save esbuild`);
  process.exit(0);
};
module.exports = { esbuild, skip };
