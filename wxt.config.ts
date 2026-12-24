import { defineConfig } from 'wxt';

export default defineConfig({
  // WXT defaults Safari to Manifest V2; use V3 everywhere so the builds match.
  manifestVersion: 3,
  manifest: {
    name: 'Wandering Inn Wiki',
    permissions: ['storage'],
  },
});
