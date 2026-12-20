// Stand-in for @forge/bridge: invoke runs the real resolvers from src/index.js against the fake Jira.
let handler = null;
module.exports = {
  __esModule: true,
  __setHandler: (h) => { handler = h; },
  invoke: (name, payload) => handler(name, payload),
  view: { getContext: async () => ({ localId: 'ari:cloud:ecosystem::extension/3a4c46bc-382e-4283-bae3-59522d6749f2/env-1/static/prior-art-page' }) },
  rovo: { isEnabled: async () => true, open: async () => {} },
};
