import { AnimationMixer, LoopOnce, MathUtils, Matrix4, PropertyBinding, Vector3 } from 'three';

const aliases = {
  idle: /idle|standing|breath/i,
  walk: /walk|stroll/i,
  run: /run|jog|sprint/i,
  jump: /jump|leap|hop/i,
};
const rootName = /^(?:(?:mixamorig|bip\d*|biped)\d*)?(?:hips|pelvis|root|rootmotion|armature)$/i;
const { clamp, euclideanModulo: wrap, lerp } = MathUtils;
const fadeDuration = 0.2;
const jumpWindup = 0.17;
const jumpRecovery = 0.24;

function inPlace(clip, actor, worldUp) {
  const result = clip.clone();
  result.tracks.forEach((track) => {
    if (!track.name.endsWith('.position')) return;
    const { nodeName } = PropertyBinding.parseTrackName(track.name);
    const node = PropertyBinding.findNode(actor, nodeName);
    if (!node || !rootName.test(node.name.replace(/[^a-z\d]/gi, ''))) return;

    const up = worldUp.clone();
    if (node.parent) up.transformDirection(new Matrix4().copy(node.parent.matrixWorld).invert());
    const rest = node.position;
    const sample = new Vector3();
    const cubic = !!track.createInterpolant.isInterpolantFactoryMethodGLTFCubicSpline;
    for (let i = 0; i + 2 < track.values.length; i += 3) {
      sample.fromArray(track.values, i);
      const isValue = !cubic || (i / 3) % 3 === 1;
      if (isValue) sample.sub(rest);
      const height = sample.dot(up);
      sample.copy(up).multiplyScalar(height);
      if (isValue) sample.add(rest);
      sample.toArray(track.values, i);
    }
  });
  return result;
}

function readGait(data) {
  const { distances, pace, touchdowns } = data ?? {};
  if (!Array.isArray(distances) || !Array.isArray(touchdowns)) return null;
  const stride = distances.at(-1);
  if (distances.length < 2 || distances[0] !== 0 || !(stride > 0)
    || !distances.every((distance, i) => Number.isFinite(distance) && (i === 0 || distance >= distances[i - 1]))
    || !Number.isFinite(pace) || pace <= 0 || touchdowns.length !== 2
    || !touchdowns.every((distance) => Number.isFinite(distance) && distance >= 0 && distance < stride)) return null;
  const [left, right] = touchdowns;
  const middle = wrap(right - left, stride);
  if (middle === 0) return null;
  return { distances, stride, pace, left, middle, distance: 0 };
}

function stepPhase(gait) {
  const offset = wrap(gait.distance - gait.left, gait.stride);
  return offset <= gait.middle ? 0.5 * offset / gait.middle
    : 0.5 + 0.5 * (offset - gait.middle) / (gait.stride - gait.middle);
}

function alignSteps(gait, from) {
  const phase = stepPhase(from);
  const offset = phase <= 0.5 ? lerp(0, gait.middle, phase * 2)
    : lerp(gait.middle, gait.stride, phase * 2 - 1);
  gait.distance = wrap(gait.left + offset, gait.stride);
}

function stepTime(gait, duration) {
  const next = gait.distances.findIndex((distance) => distance > gait.distance);
  const start = gait.distances[next - 1];
  const between = (gait.distance - start) / (gait.distances[next] - start);
  return duration * (next - 1 + between) / (gait.distances.length - 1);
}

export class CharacterAnimator {
  constructor() {
    this.gaits = new Map();
  }

  bind(asset, spec) {
    this.mixer?.stopAllAction();
    if (this.actor) this.mixer?.uncacheRoot(this.actor);
    this.actor = asset?.asset;
    this.mixer = null;
    this.actions = {};
    this.gaits.clear();
    this.playing = new Set();
    this.blend = null;
    this.jumpTiming = null;
    this.current = null;
    this.state = null;
    if (!asset?.animations.length) return;

    this.actor.updateWorldMatrix(true, true);
    this.mixer = new AnimationMixer(this.actor);
    const worldUp = new Vector3(0, 1, 0).transformDirection(asset.frame.matrixWorld);
    const locomotion = this.actor.getObjectByName('LUCA_CHARACTER')?.userData.locomotion;
    const gaits = { walk: readGait(locomotion?.walk), run: readGait(locomotion?.run) };
    const clips = gaits.walk && gaits.run ? asset.animations
      : asset.animations.map((clip) => inPlace(clip, this.actor, worldUp));
    this.motionScale = asset.frame.scale.x;
    this.referenceScale = this.motionScale / (spec?.scale ?? 1);
    for (const [state, pattern] of Object.entries(aliases)) {
      const override = spec?.clips?.[state];
      const assigned = typeof override === 'string' ? override.toLowerCase() : '';
      const clip = (assigned && clips.find((item) => item.name.toLowerCase() === assigned))
        || clips.find((item) => pattern.test(item.name));
      if (!clip) continue;
      const action = this.mixer.clipAction(clip);
      if (state === 'jump') {
        action.setLoop(LoopOnce, 1);
        action.clampWhenFinished = true;
        const timing = locomotion?.jump;
        if (timing && timing.windup >= 0 && timing.windup < timing.takeoff
          && timing.takeoff < timing.landing && timing.landing < clip.duration) this.jumpTiming = timing;
      }
      if (gaits[state]) this.gaits.set(action, gaits[state]);
      this.actions[state] = action;
    }
    this.defaultAction = this.mixer.clipAction(clips[0]);
  }

  pace(run) {
    const gait = this.gaits.get(this.actions?.[run ? 'run' : 'walk']);
    return gait ? gait.pace * this.referenceScale : null;
  }

  get windup() {
    return this.jumpTiming ? jumpWindup : 0;
  }

  get recovery() {
    return this.jumpTiming ? jumpRecovery : 0;
  }

  setAction(next) {
    const previous = this.current;
    const nextGait = this.gaits.get(next);
    if (!this.playing.has(next)) {
      const jumping = next === this.actions.jump;
      const speed = nextGait || (jumping && this.jumpTiming) ? 0
        : jumping ? Math.max(0.2, next.getClip().duration / 0.62) : 1;
      next.reset().setEffectiveTimeScale(speed).play();
      if (nextGait) {
        const previousGait = this.gaits.get(previous);
        if (previousGait) alignSteps(nextGait, previousGait);
        else nextGait.distance = 0;
      }
    }
    this.current = next;
    if (!previous) {
      this.playing.add(next);
      return;
    }
    if (this.playing.size === 1 && previous.getEffectiveWeight() >= 0.999) {
      this.blend = null;
      previous.crossFadeTo(next.setEffectiveWeight(1), fadeDuration);
    } else {
      // A new input during a fade starts from the last mixed weights.
      const weights = new Map([...this.playing].map((action) => [action, action.getEffectiveWeight()]));
      if (!weights.has(next)) weights.set(next, 0);
      for (const [action, weight] of weights) action.setEffectiveWeight(weight);
      this.blend = { weights, time: 0 };
    }
    this.playing.add(next);
  }

  jumpTime(phase, flightTime, duration) {
    const { windup, takeoff, landing } = this.jumpTiming;
    if (phase.name === 'windup') return lerp(windup, takeoff, clamp(phase.time / this.windup, 0, 1));
    if (phase.name === 'air') return lerp(takeoff, landing, clamp(phase.time / flightTime, 0, 1));
    return lerp(landing, Math.min(duration, landing + 0.47), clamp(phase.time / this.recovery, 0, 1));
  }

  update(dt, state, distance, jump, flightTime) {
    if (!this.mixer) return;
    if (state !== this.state) {
      this.state = state;
      const action = this.actions[state]
        ?? (state === 'run' ? this.actions.walk : null)
        ?? (state === 'jump' ? this.current : null)
        ?? this.actions.idle ?? this.actions.walk ?? this.defaultAction;
      if (action !== this.current) this.setAction(action);
    }
    for (const action of this.playing) {
      const gait = this.gaits.get(action);
      if (gait) {
        gait.distance = wrap(gait.distance + distance / this.motionScale, gait.stride);
        action.time = stepTime(gait, action.getClip().duration);
      }
    }
    const jumpAction = this.actions.jump;
    if (jump && this.jumpTiming && this.current === jumpAction) {
      jumpAction.time = this.jumpTime(jump, flightTime, jumpAction.getClip().duration);
    }
    if (this.blend) {
      this.blend.time += dt;
      const weight = Math.min(1, this.blend.time / fadeDuration);
      for (const [action, from] of this.blend.weights) {
        action.setEffectiveWeight(lerp(from, action === this.current ? 1 : 0, weight));
      }
      if (weight === 1) this.blend = null;
    }
    this.mixer.update(dt);
    for (const action of this.playing) {
      if (action === this.current || action.getEffectiveWeight() > 0) continue;
      action.stop();
      this.playing.delete(action);
    }
  }
}
