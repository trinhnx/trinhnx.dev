import fs from 'node:fs';
import path from 'node:path';

const distAppsDir = path.resolve(import.meta.dirname, '../dist/apps');

if (fs.existsSync(distAppsDir)) {
  for (const entry of fs.readdirSync(distAppsDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const appDir = path.join(distAppsDir, entry.name);
    for (const doc of ['privacy', 'terms']) {
      const indexFile = path.join(appDir, doc, 'index.html');
      const flatFile = path.join(appDir, `${doc}.html`);
      if (fs.existsSync(indexFile)) {
        fs.copyFileSync(indexFile, flatFile);
      }
    }
  }
}
