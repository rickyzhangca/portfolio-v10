export const getDomBodyAnimate = (domElevated: boolean, pressed: boolean) => {
  if (domElevated) {
    return {
      opacity: 1,
      rotateX: -6,
      rotateY: pressed ? -19 : -22,
      rotateZ: -4,
      scale: 1.07,
      x: pressed ? 5 : 10,
      y: pressed ? -22 : -26,
    };
  }
  if (pressed) {
    return {
      opacity: 1,
      rotateX: 0,
      rotateY: -5,
      rotateZ: 0.5,
      scale: 0.99,
      x: -4,
      y: -2,
    };
  }
  return {
    opacity: 1,
    rotateX: 0,
    rotateY: 0,
    rotateZ: 0,
    scale: 1,
    x: 0,
    y: 0,
  };
};

export const DOM_REST_SHADOW = { opacity: 0.19, scale: 1, x: 0, y: 9 };
export const DOM_REST_SHADOW_BLUR = 4.5;

export const getDomShadowAnimate = (domElevated: boolean, pressed: boolean) => {
  if (domElevated) {
    return { opacity: 0.13, scale: 1.03, x: -6, y: 20 };
  }
  if (pressed) {
    return { opacity: 0.21, scale: 0.99, x: 0, y: 6 };
  }
  return DOM_REST_SHADOW;
};
