import { LAMP_FOLLOW_RATE } from "@/lib/lamp-config";
import { hasListeners, runListeners } from "./desk-lamp-listeners";
import { writeNightVariable } from "./desk-lamp-night";
import { updateLampLight } from "./desk-lamp-rig";
import {
  NOCTURNE_EPSILON,
  POSITION_EPSILON,
  restingPosition,
  smoothStep,
  lampState as state,
  targetNightMix,
} from "./desk-lamp-state";

const NOCTURNE_TRANSITION_RATE = 7;
const MAX_CATCH_UP_MS = 600;
const FIRST_MOVE_MS = 500;

/** Advance the light once, then run all reads before any listener writes. */
export const tickLamp = (time: number) => {
  if (state.pauses.size || document.hidden || !hasListeners()) {
    return;
  }
  const goal = state.target ?? restingPosition();
  const elapsed = state.lastTime
    ? Math.max(0, Math.min((time - state.lastTime) / 1000, 0.1))
    : 1 / 60;
  state.lastTime = time;
  const targetNocturne = targetNightMix();
  let transitioningNocturne = false;
  if (Math.abs(targetNocturne - state.nocturneMix) >= NOCTURNE_EPSILON) {
    const follow = 1 - Math.exp(-elapsed * NOCTURNE_TRANSITION_RATE);
    state.nocturneMix += (targetNocturne - state.nocturneMix) * follow;
    if (Math.abs(targetNocturne - state.nocturneMix) < NOCTURNE_EPSILON) {
      state.nocturneMix = targetNocturne;
    } else {
      transitioningNocturne = true;
    }
  } else {
    state.nocturneMix = targetNocturne;
  }

  let moving = false;
  if (state.nocturneMix < 1) {
    // Ease the goal, not the follower, so a moving pointer stays live.
    const first = state.firstMove;
    let { x, y } = goal;
    if (first && time < first.start + FIRST_MOVE_MS) {
      const mix = smoothStep(Math.max(0, time - first.start) / FIRST_MOVE_MS);
      x = first.x + (x - first.x) * mix;
      y = first.y + (y - first.y) * mix;
    } else {
      state.firstMove = null;
    }
    const follow = 1 - Math.exp(-elapsed * LAMP_FOLLOW_RATE);
    state.lamp.x += (x - state.lamp.x) * follow;
    state.lamp.y += (y - state.lamp.y) * follow;
    moving =
      state.firstMove !== null ||
      Math.hypot(goal.x - state.lamp.x, goal.y - state.lamp.y) >=
        POSITION_EPSILON;
    if (!moving) {
      Object.assign(state.lamp, goal);
    }
  } else {
    Object.assign(state.lamp, goal);
  }

  if (state.catchingUp) {
    state.catchUpSince ||= time;
    if (
      state.nocturneMix >= 1 ||
      Math.hypot(goal.x - state.lamp.x, goal.y - state.lamp.y) < 2 ||
      time - state.catchUpSince > MAX_CATCH_UP_MS
    ) {
      state.catchingUp = false;
    }
  }
  updateLampLight();
  state.markPrePaint();
  if (moving || transitioningNocturne) {
    state.wake();
  }
  runListeners(state.lit, time, elapsed);
  writeNightVariable(state.nocturneMix);
};
