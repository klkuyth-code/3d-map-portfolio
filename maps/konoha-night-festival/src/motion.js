import * as THREE from 'three';
import { ACADEMY, getLandY, rng, streetCenter } from './blueprint.js';

const TAU = Math.PI * 2;

function airParticles(scene, count, petals, random) {
  const positions = new Float32Array(count * 3);
  const diameter = new Float32Array(count);
  const phases = new Float32Array(count);
  const data = Array.from({ length: count }, (_, i) => {
    const street = !petals && i % 5 !== 0;
    const courtyard = petals ? i % 5 !== 0 : i % 7 === 0;
    const z = courtyard ? ACADEMY.treeZ + (random() - .53) * 12 : -42 + random() * 106;
    const x = courtyard ? ACADEMY.treeX + (random() - .44) * 10
      : street ? streetCenter(z) + (random() - .5) * 12 : (random() - .5) * 72;
    diameter[i] = (petals ? .038 : .030) + random() ** 2 * (petals ? .077 : .128);
    phases[i] = random() * TAU;
    return { x, z, y: getLandY(x, z), drift: random(), phase: phases[i] };
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('diameter', new THREE.BufferAttribute(diameter, 1));
  geo.setAttribute('phase', new THREE.BufferAttribute(phases, 1));
  const material = new THREE.ShaderMaterial({
    name: petals ? 'Translucent sakura petals' : 'Summer fireflies',
    depthWrite: false, transparent: true, blending: petals ? THREE.NormalBlending : THREE.AdditiveBlending,
    defines: petals ? { PETALS: 1 } : {},
    uniforms: { size: { value: 750 }, time: { value: 0 } },
    vertexShader: [
      'uniform float size; attribute float diameter; attribute float phase; varying float seed; varying float distanceToEye;',
      'void main(){seed=phase;vec4 p=modelViewMatrix*vec4(position,1.);distanceToEye=-p.z;',
      'gl_Position=projectionMatrix*p;gl_PointSize=clamp(diameter*size/max(.35,-p.z),1.,70.);}',
    ].join('\n'),
    fragmentShader: [
      'uniform float time; varying float seed; varying float distanceToEye;',
      'void main(){',
      '  vec2 p=gl_PointCoord-.5;',
      '  float fog=exp(-distanceToEye*distanceToEye*.000013);',
      '  #ifdef PETALS',
      '    float a=time*.68+seed;vec2 q=mat2(cos(a),sin(a),-sin(a),cos(a))*p;',
      '    float shape=length(vec2(q.x*(1.24+.28*cos(a)),q.y*2.65));',
      '    float cut=1.-smoothstep(.415,.49,shape);',
      '    float crease=.26*smoothstep(.04,.40,q.x+.21);',
      '    gl_FragColor=vec4(vec3(.91,.38,.55)*(1.+crease),cut*(.50+.22*sin(seed))*fog);',
      '  #else',
      '    float d=length(p);float pulse=.54+.46*sin(time*(1.07+.18*cos(seed))+seed);',
      '    float halo=exp(-d*d*22.)*(1.-smoothstep(.32,.50,d));',
      '    float core=1.-smoothstep(.045,.129,d);',
      '    gl_FragColor=vec4(vec3(3.9,1.89,.39),fog*pulse*(halo*.43+core*.67));',
      '  #endif',
      '}',
    ].join('\n'),
  });
  const points = new THREE.Points(geo, material);
  points.frustumCulled = false;
  points.userData.bloom = !petals;
  points.renderOrder = petals ? 12 : 13;
  scene.add(points);
  return (t, height) => {
    material.uniforms.time.value = t;
    material.uniforms.size.value = height * 1.13;
    data.forEach(({ x, y, z, drift, phase }, i) => {
      if (petals) {
        const age = (t * (.13 + .071 * drift) + phase) % 1;
        geo.attributes.position.setXYZ(i, x + age * 2.4 + Math.sin(phase + t * .9) * .36,
          y + .33 + (1 - age) * (4 + drift * 4.2), z + age * 1.46);
      } else {
        geo.attributes.position.setXYZ(i, x + Math.sin(t * .79 + phase) * (.35 + drift),
          y + .74 + drift * 5.05 + Math.cos(t * .83 + phase) * .29,
          z + .76 * Math.sin(t * .48 + phase * 1.63));
      }
    });
    geo.attributes.position.needsUpdate = true;
  };
}

export function buildMotion(scene, materials, kit) {
  const random = rng(440213);
  const fireflies = airParticles(scene, 297, false, random);
  const petals = airParticles(scene, 83, true, random);
  const swing = kit.named.get('academy_swing');
  const steam = kit.steamSources.flatMap(([x, y, z]) => Array.from({ length: 7 }, (_, i) => {
    const material = new THREE.SpriteMaterial({ color: '#FDE7D9', map: materials.textures.get('anime_steam.png'),
      transparent: true, depthWrite: false, opacity: 0 });
    const sprite = new THREE.Sprite(material);
    sprite.renderOrder = 5;
    scene.add(sprite);
    return { sprite, x, y, z, phase: (i + random() * .6) / 7, bend: random() * TAU };
  }));
  return (time, height) => {
    fireflies(time, height);
    petals(time, height);
    kit.festival.update(time);
    kit.waveNoren?.(time);
    kit.waveBanners(time);
    for (const { sprite, x, y, z, phase, bend } of steam) {
      const age = (time * .46 + phase) % 1;
      const curl = Math.sin(age * 7.9 + bend);
      sprite.position.set(x - .29 * age + .17 * curl * age, y + .90 * age, z + .11 * age);
      sprite.scale.set(.115 + .30 * age, .21 + .31 * age, 1);
      sprite.material.opacity = .56 * Math.sin(Math.PI * age) * (1 - .64 * age);
      sprite.material.rotation = curl * .42;
    }
    swing.rotation.x = Math.sin(time * 1.25) * .041 + Math.sin(time * 2.64) * .006;
    swing.rotation.z = Math.sin(time * 1.40 + .7) * .012;
  };
}
