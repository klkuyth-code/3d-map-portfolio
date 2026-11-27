import { BackSide, Color, DoubleSide, FrontSide, Mesh, ShaderMaterial, UniformsLib, UniformsUtils } from 'three';

const vertexShader = `
  varying vec3 vViewPosition;
  varying vec3 vSurfaceNormal;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPosition;
  #include <common>
  #include <fog_pars_vertex>

  void main() {
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    vViewPosition = -mvPosition.xyz;
    vSurfaceNormal = normalize(normalMatrix * normal);
    vWorldNormal = inverseTransformDirection(vSurfaceNormal, viewMatrix);
    vWorldPosition = (modelMatrix * vec4(position, 1.0)).xyz;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;

const fragmentShader = `
  varying vec3 vViewPosition;
  varying vec3 vSurfaceNormal;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPosition;
  uniform float uBody;
  uniform float uRim;
  uniform vec3 uGlassTint;
  uniform float uAlphaScale;
  uniform float uTime;
  uniform float uSoapFilm;
  uniform samplerCube uOceanReflection;
  uniform mat3 uReflectionFrame;
  #include <common>
  #include <fog_pars_fragment>

  void main() {
    vec3 n = normalize(vSurfaceNormal);
    vec3 eye = isOrthographic ? vec3(0.0, 0.0, 1.0) : normalize(vViewPosition);
    float grazing = clamp(1.0 - abs(dot(n, eye)), 0.0, 1.0);
    float rim = pow(grazing, 4.4);
    float core = pow(grazing, 12.0);
    float rimShoulder = pow(grazing, 2.45);
    vec3 worldNormal = normalize(vWorldNormal);
    vec3 worldEye = inverseTransformDirection(eye, viewMatrix);
    vec3 ripple = 0.012 * vec3(
      sin(dot(vWorldPosition, vec3(.82, .58, .31)) + uTime * .32),
      0., cos(dot(vWorldPosition, vec3(-.34, .61, .75)) - uTime * .24));
    vec3 direction = uReflectionFrame * reflect(-worldEye, normalize(worldNormal + ripple));
    vec3 sea = textureLod(uOceanReflection, direction, 0.75 + 1.12 * (1.0 - uSoapFilm)).rgb;
    float waterGlow = dot(sea, vec3(0.2126, 0.7152, 0.0722));
    float top = smoothstep(-0.12, 0.85, worldNormal.y);
    float glint = smoothstep(0.21, 0.82, waterGlow) * (0.26 + 0.74 * top);
    float film = grazing * 11.8 + worldNormal.y * 3.8 + worldNormal.x * 2.5
      + 0.62 * sin(dot(vWorldPosition.xz, vec2(0.23, 0.16)) + uTime * 0.15);
    vec3 bands = pow(max(vec3(0.0), 0.5 + 0.5 * cos(film + vec3(0.1, 2.18, 4.33))), vec3(2.1));
    vec3 cyan = vec3(0.15, 1.04, 1.68);
    vec3 orchid = vec3(1.38, 0.39, 1.15);
    vec3 gold = vec3(1.46, 0.99, 0.43);
    vec3 iridescence = (cyan * bands.x + orchid * bands.y + gold * bands.z) / (bands.x + bands.y + bands.z);
    vec3 rimColor = mix(cyan, iridescence, uSoapFilm * 0.71);
    vec3 body = mix(uGlassTint * 0.73, sea * 1.42, 0.68);
    vec3 reflected = mix(body, rimColor, smoothstep(0.29, 0.98, grazing) * 0.84);
    reflected += sea * glint * (0.78 + 0.52 * rimShoulder);
    reflected += mix(cyan, vec3(0.68, 1.29, 1.37), 0.52) * core * uSoapFilm * 0.26;
    float alpha = clamp(uBody + uRim * rim + 0.155 * core + 0.045 * rimShoulder
      + 0.060 * glint, uBody, 0.70) * uAlphaScale;
    gl_FragColor = vec4(reflected, alpha);
    #ifdef FOG_EXP2
      float fogAmount = 1. - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
      gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, 0.42 * fogAmount);
    #endif
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const styles = {
  enclosure: { body: 0.013, rim: 0.55, tint: '#69c8df', soapFilm: 1 },
  bubble: { body: 0.102, rim: 0.62, tint: '#90d7ec', order: 3 },
  bottle: { body: 0.117, rim: 0.52, tint: '#81dec6', order: 2 },
};

function glassMaterial(name, style, side, time, reflection, alphaScale = 1) {
  const material = new ShaderMaterial({
    name,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side,
    forceSinglePass: true,
    fog: true,
    vertexShader,
    fragmentShader,
    uniforms: UniformsUtils.merge([UniformsLib.fog, {
      uBody: { value: style.body },
      uRim: { value: style.rim },
      uGlassTint: { value: new Color(style.tint) },
      uAlphaScale: { value: alphaScale },
      uSoapFilm: { value: style.soapFilm ?? 0.25 },
    }]),
  });
  material.uniforms.uTime = time;
  Object.assign(material.uniforms, reflection);
  return material;
}

export function applyPreviewGlass(root, time, reflection) {
  const materials = new Map();
  const enclosures = [];
  root.traverse((object) => {
    if (!object.isMesh) return;
    const kind = object.userData.glassKind ?? object.parent?.userData.glassKind;
    const style = styles[kind];
    if (!style) return;
    if (kind === 'enclosure') {
      enclosures.push(object);
      return;
    }
    if (!materials.has(kind)) {
      materials.set(kind, glassMaterial(`Glass · ${kind}`, style, DoubleSide, time, reflection));
    }
    object.material = materials.get(kind);
    object.renderOrder = style.order;
    object.castShadow = false;
  });
  const outside = glassMaterial('Enclosure · outer face', styles.enclosure, FrontSide, time, reflection);
  const inside = glassMaterial('Enclosure · inner face', styles.enclosure, BackSide, time, reflection, 0.46);
  enclosures.forEach((glass, index) => {
    // The six independent skins use fixed ranks so an orbit cannot swap their transparent order.
    const order = glass.userData.glassOrder ?? index + 1;
    const innerFace = new Mesh(glass.geometry, inside);
    innerFace.name = `${glass.name}_InnerFace`;
    innerFace.frustumCulled = false;
    innerFace.renderOrder = 10 + order;
    innerFace.raycast = () => {};
    glass.add(innerFace);
    glass.material = outside;
    glass.frustumCulled = false;
    glass.castShadow = false;
    glass.receiveShadow = false;
    glass.renderOrder = 30 + order;
  });
}
