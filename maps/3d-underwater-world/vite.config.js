import { defineConfig } from 'vite';
import { createReadStream, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const externalDir = fileURLToPath(new URL('./public/assets/external/', import.meta.url));
const assetPath = 'assets/external';
const modelName = /^[a-zA-Z0-9_.-]+\.glb$/i;

function catalog(directory) {
  const files = {};
  let entries;
  try {
    entries = readdirSync(directory, { withFileTypes: true });
  } catch (error) {
    if (error.code === 'ENOENT') return JSON.stringify({ files });
    throw error;
  }
  for (const entry of entries) {
    if (!entry.isFile() || !modelName.test(entry.name)) continue;
    const info = statSync(join(directory, entry.name), { bigint: true, throwIfNoEntry: false });
    if (info?.isFile()) files[entry.name] = `${info.mtimeNs}-${info.ctimeNs}-${info.size}`;
  }
  return JSON.stringify({ files });
}

function serveCatalog(server, directory) {
  server.middlewares.use('/' + assetPath, (request, response, next) => {
    if (request.method !== 'GET') return next();
    const name = request.url.split('?')[0].slice(1);
    if (name === 'catalog.json') {
      response.setHeader('Content-Type', 'application/json');
      response.setHeader('Cache-Control', 'no-store');
      response.end(catalog(directory));
    } else if (modelName.test(name)) {
      response.setHeader('Cache-Control', 'no-store');
      const stream = createReadStream(join(directory, name));
      stream.once('open', () => {
        response.setHeader('Content-Type', 'model/gltf-binary');
        stream.pipe(response);
      });
      stream.once('error', () => {
        if (!response.headersSent) response.statusCode = 204;
        response.end();
      });
      response.once('close', () => stream.destroy());
    } else {
      next();
    }
  });
}

function externalAssetCatalog() {
  return {
    name: 'portorosso-external-asset-catalog',
    configureServer: (server) => serveCatalog(server, externalDir),
    configurePreviewServer: (server) => serveCatalog(server,
      resolve(server.config.root, server.config.build.outDir, assetPath)),
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: assetPath + '/catalog.json', source: catalog(externalDir) });
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [externalAssetCatalog()],
  build: {
    sourcemap: false,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'three-core', test: /[/\\]three[/\\]build[/\\]three\.core\.js$/ },
            { name: 'three-webgl', test: /[/\\]three[/\\]build[/\\]three\.module\.js$/ },
          ],
        },
      },
    },
  },
  server: {
    host: '127.0.0.1',
    watch: {
      usePolling: true,
      interval: 280,
      ignored: ['**/public/assets/external/**'],
    },
  },
});
