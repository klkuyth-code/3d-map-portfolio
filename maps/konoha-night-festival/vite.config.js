import { defineConfig } from 'vite';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { INTERACTIONS } from './src/blueprint.js';

function festivalVideos() {
  const id = 'virtual:konoha-festival-videos';
  const resolved = '\0' + id;
  let files;
  return {
    name: 'konoha-festival-videos',
    configResolved({ publicDir, base }) {
      files = INTERACTIONS.map(spot => [spot.id, base + spot.video, resolve(publicDir, spot.video)]);
    },
    resolveId(module) { if (module === id) return resolved; },
    load(module) {
      if (module !== resolved) return;
      const available = files.filter(([, , file]) => existsSync(file)).map(([key, url]) => [key, url]);
      return 'export default ' + JSON.stringify(Object.fromEntries(available));
    },
    configureServer(server) {
      function refresh(file) {
        if (!files.some(([, , source]) => source === resolve(file))) return;
        const module = server.moduleGraph.getModuleById(resolved);
        if (module) server.moduleGraph.invalidateModule(module);
        server.ws.send({ type: 'full-reload' });
      }
      server.watcher.on('add', refresh);
      server.watcher.on('unlink', refresh);
    },
  };
}
export default defineConfig({
  base: './',
  plugins: [festivalVideos()],
  optimizeDeps: {
    noDiscovery: true,
    include: [
      'three', 'three/addons/controls/OrbitControls.js', 'three/addons/geometries/DecalGeometry.js',
      'three/addons/utils/BufferGeometryUtils.js', 'three/addons/postprocessing/EffectComposer.js',
      'three/addons/postprocessing/RenderPass.js', 'three/addons/postprocessing/UnrealBloomPass.js',
      'three/addons/shaders/OutputShader.js', 'three/addons/postprocessing/Pass.js',
      'three/addons/postprocessing/ShaderPass.js', 'three/addons/loaders/GLTFLoader.js',
      'three/addons/loaders/DRACOLoader.js',
    ],
  },
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'three-core', test: /[\\/]three[\\/]build[\\/]three\.core\.js$/ },
            { name: 'three-webgl', test: /[\\/]three[\\/]build[\\/]three\.module\.js$/ },
          ],
        },
      },
    },
  },
});
