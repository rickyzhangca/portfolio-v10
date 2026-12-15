import { PLANE_PERSPECTIVE } from "@/components/lighting/lit-plane-support";
import { PLANE_HEIGHT, PLANE_WIDTH } from "@/lib/origami-plane";
import { type FlightFramePose, REST_ROLL_RAD } from "@/lib/plane-flight";
import { DOM_REST_SHADOW, DOM_REST_SHADOW_BLUR } from "./paper-plane-dom-pose";
import { RAD_TO_DEG, smoothstep01 } from "./plane-flight-overlay-support";

const LAUNCH_POSE_BLEND_MS = 220;

export const measureDomFlightStart = (origin: HTMLElement | null) => {
  const body = origin?.querySelector("[data-paper-plane-body]");
  const shadow = origin?.querySelector("[data-paper-plane-shadow]");
  const blur = shadow?.querySelector("feGaussianBlur");
  if (!(body && shadow && blur)) {
    return null;
  }
  const bodyStyle = getComputedStyle(body);
  const shadowStyle = getComputedStyle(shadow);
  return {
    body: new DOMMatrixReadOnly(bodyStyle.transform).toFloat64Array(),
    shadow: new DOMMatrixReadOnly()
      .translate(0, -DOM_REST_SHADOW.y)
      .multiply(new DOMMatrixReadOnly(shadowStyle.transform))
      .toFloat64Array(),
    shadowBlur: blur.stdDeviationX.baseVal,
    shadowOpacity: Number(shadowStyle.opacity),
  };
};

const fadeTransform = (matrix: Float64Array | undefined, weight: number) => {
  if (!matrix || weight === 0) {
    return "";
  }
  const values = matrix.map((value, i) => {
    const identity = i % 5 === 0 ? 1 : 0;
    return identity + (value - identity) * weight;
  });
  return ` matrix3d(${values.join(",")})`;
};

export const applyDomFallback = (
  pose: FlightFramePose,
  scale: number,
  planeEl: HTMLDivElement | null,
  shadowEl: HTMLDivElement | null,
  launch: ReturnType<typeof measureDomFlightStart>,
  elapsedMs: number
) => {
  const vw = Math.max(1, window.innerWidth);
  const vh = Math.max(1, window.innerHeight);
  const dz = Math.max(PLANE_PERSPECTIVE - pose.z, 80);
  const perspScale = (PLANE_PERSPECTIVE / dz) * scale;
  const projX = vw * 0.5 + (pose.x - vw * 0.5) * (PLANE_PERSPECTIVE / dz);
  const projY = vh * 0.5 + (pose.y - vh * 0.5) * (PLANE_PERSPECTIVE / dz);
  const roll = pose.roll - REST_ROLL_RAD;
  const blend = launch ? 1 - smoothstep01(elapsedMs / LAUNCH_POSE_BLEND_MS) : 0;
  const yaw = `rotateZ(${(pose.yaw * RAD_TO_DEG).toFixed(2)}deg)`;

  if (planeEl) {
    planeEl.style.opacity = pose.opacity.toFixed(4);
    // At handoff this is the desk's own scale, heading and local perspective
    // followed by the live CSS pose. The artwork already includes rest roll.
    planeEl.style.transform =
      `translate3d(${(projX - PLANE_WIDTH * 0.5).toFixed(2)}px, ${(projY - PLANE_HEIGHT * 0.5).toFixed(2)}px, 0) ` +
      `scale(${perspScale.toFixed(4)}) ${yaw} perspective(${PLANE_PERSPECTIVE}px) ` +
      `rotateY(${(-pose.pitch * RAD_TO_DEG).toFixed(2)}deg) ` +
      `rotateX(${(roll * RAD_TO_DEG).toFixed(2)}deg)${fadeTransform(launch?.body, blend)}`;
  }
  if (shadowEl) {
    const shadowOffset = Math.min(pose.z * 0.28, 70);
    const opacity = DOM_REST_SHADOW.opacity * pose.shadowOpacity;
    shadowEl.style.opacity = (
      launch ? opacity + (launch.shadowOpacity - opacity) * blend : opacity
    ).toFixed(4);
    shadowEl.style.transform =
      `translate3d(${(pose.x - PLANE_WIDTH * 0.5 - shadowOffset * 0.3).toFixed(2)}px, ${(pose.y - PLANE_HEIGHT * 0.5 + shadowOffset).toFixed(2)}px, 0) ` +
      `scale(${(scale * (1 + pose.z * 0.0012)).toFixed(4)}) ` +
      `${yaw} translateY(${DOM_REST_SHADOW.y}px)${fadeTransform(launch?.shadow, blend)}`;
    const blur = DOM_REST_SHADOW_BLUR + Math.min(pose.z * 0.1, 2.5);
    shadowEl
      .querySelector("feGaussianBlur")
      ?.setAttribute(
        "stdDeviation",
        (blur + ((launch?.shadowBlur ?? blur) - blur) * blend).toFixed(2)
      );
  }
};
