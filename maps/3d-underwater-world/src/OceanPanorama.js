import {
  BufferGeometry, CanvasTexture, EquirectangularReflectionMapping, Float32BufferAttribute, LinearFilter,
  Matrix3, Matrix4, Mesh, PMREMGenerator,
  RepeatWrapping, ShaderMaterial, SRGBColorSpace, TextureLoader, Vector2,
} from 'three';

export const panoramaSampling = `
  uniform sampler2D uOceanPanorama;
  uniform mat3 uOceanRotation;
  uniform mat4 uOceanCamera;
  uniform mat4 uOceanProjection;
  uniform vec2 uOceanViewport;
  uniform float uOceanOrtho;
  uniform float uOceanBrightness;

  vec3 oceanViewDirection(vec2 uv) {
    vec2 xy = uv * 2. - 1.;
    if (uOceanOrtho > 0.5) {
      // A virtual level lens frames the distant painting behind the orthographic foreground.
      vec3 forward = normalize(vec3(-uOceanCamera[2].x, 0., -uOceanCamera[2].z));
      vec3 right = normalize(vec3(uOceanCamera[0].x, 0., uOceanCamera[0].z));
      float sweep = clamp(uOceanViewport.x / uOceanViewport.y * 0.63, 0.45, 1.45);
      float horizon = uv.y * 0.64 - 0.405;
      float surface = 0.068 + (uv.y - 0.74) * 1.54;
      float tilt = mix(horizon, surface, smoothstep(0.73, 0.86, uv.y));
      float pitch = mix(tilt, xy.y * 0.46 - 0.65, step(1.5, uOceanOrtho));
      return cos(pitch) * normalize(forward + right * xy.x * sweep) + vec3(0., sin(pitch), 0.);
    }
    vec3 eyeRay = (uOceanProjection * vec4(xy, 1., 1.)).xyz;
    return normalize(mat3(uOceanCamera) * eyeRay);
  }

  vec3 oceanPixel(vec2 screenUV) {
    vec3 direction = uOceanRotation * oceanViewDirection(screenUV);
    vec2 uv = vec2(0.5 + atan(direction.z, direction.x) * 0.1591549431,
      0.5 + asin(clamp(direction.y, -1., 1.)) * 0.3183098862);
    // Correct the longitude derivatives so the seam does not select a coarse mip level.
    vec2 gradientX = dFdx(uv);
    vec2 gradientY = dFdy(uv);
    gradientX.x -= floor(gradientX.x + 0.5);
    gradientY.x -= floor(gradientY.x + 0.5);
    vec3 source = textureGrad(uOceanPanorama, uv, gradientX, gradientY).rgb;
    float luma = dot(source, vec3(0.2126, 0.7152, 0.0722));
    float blueWater = smoothstep(-0.24, 0.28, direction.y) * (1. - 0.72 * smoothstep(0.56, 0.93, luma));
    return source * mix(vec3(1.), vec3(0.72, 1.03, 1.11), blueWater * 0.79) * uOceanBrightness;
  }
`;

export async function loadOceanPanorama(renderer, scene, url, yaw) {
  const image = await new TextureLoader().loadAsync(url);
  image.mapping = EquirectangularReflectionMapping;
  image.colorSpace = SRGBColorSpace;
  image.wrapS = RepeatWrapping;
  image.name = 'Undersea · periodic 360° panorama';
  scene.background = image;
  scene.backgroundRotation.set(0, yaw, 0);
  scene.backgroundIntensity = 0.84;

  const reduced = document.createElement('canvas');
  reduced.width = 1024;
  reduced.height = 512;
  const context = reduced.getContext('2d');
  context.imageSmoothingQuality = 'high';
  context.drawImage(image.image, 0, 0, reduced.width, reduced.height);
  const probe = new CanvasTexture(reduced, EquirectangularReflectionMapping);
  probe.colorSpace = SRGBColorSpace;
  probe.wrapS = RepeatWrapping;
  probe.generateMipmaps = false;
  probe.minFilter = LinearFilter;
  const generator = new PMREMGenerator(renderer);
  const environment = generator.fromEquirectangular(probe);
  generator.dispose();
  probe.dispose();
  scene.environment = environment.texture;
  scene.environmentRotation.copy(scene.backgroundRotation);
  scene.environmentIntensity = 0.48;

  const rotation = new Matrix3().setFromMatrix4(new Matrix4().makeRotationY(-yaw));
  const uniforms = {
    uOceanPanorama: { value: scene.background },
    uOceanRotation: { value: rotation },
    uOceanCamera: { value: new Matrix4() },
    uOceanProjection: { value: new Matrix4() },
    uOceanViewport: { value: new Vector2(1, 1) },
    uOceanOrtho: { value: 0 },
    uOceanBrightness: { value: scene.backgroundIntensity },
  };
  const material = new ShaderMaterial({
    name: 'Undersea equirectangular background',
    vertexShader: `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = vec4(position.xy, 1., 1.); }
    `,
    fragmentShader: `
      varying vec2 vUv;
      ${panoramaSampling}
      void main() { gl_FragColor = vec4(oceanPixel(vUv), 1.); }
    `,
    uniforms, depthTest: false, depthWrite: false, toneMapped: false,
  });
  const triangle = new BufferGeometry();
  triangle.setAttribute('position', new Float32BufferAttribute([-1, 3, 0, -1, -1, 0, 3, -1, 0], 3));
  triangle.setAttribute('uv', new Float32BufferAttribute([0, 2, 0, 0, 2, 0], 2));
  const screen = new Mesh(triangle, material);
  screen.name = 'OCEAN_PANORAMA';
  screen.frustumCulled = false;
  screen.renderOrder = -1000;
  scene.add(screen);

  return {
    material,
    uniforms,
    reflection: {
      uOceanReflection: { value: scene.environment },
      uReflectionFrame: { value: rotation },
    },
    prepare(camera, width, height) {
      camera.updateMatrixWorld();
      uniforms.uOceanCamera.value.copy(camera.matrixWorld);
      uniforms.uOceanProjection.value.copy(camera.projectionMatrixInverse);
      uniforms.uOceanViewport.value.set(width, height);
      uniforms.uOceanOrtho.value = camera.isOrthographicCamera ? (camera.matrixWorld.elements[9] > 0.96 ? 2 : 1) : 0;
      uniforms.uOceanBrightness.value = scene.backgroundIntensity;
    },
  };
}
