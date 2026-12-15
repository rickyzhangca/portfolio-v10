export struct Frame {
  viewportCam: vec4f,      // viewport.xy, cam.xy
  scaleTime: vec4f,        // scale, time, dpr, reducedMotion
  worldSun: vec4f,         // world.xy, sunDir.xy
  windDt: vec4f,           // windDir.xy, dt, exposure
  cloudFlags: vec4f,       // light grid active, eye Z, ptrActive, renderMode
  pointerWorld: vec4f,     // ptrWorld.xy, ptrVelWorld.xy
  ripple: vec4f,           // rippleX, rippleY, rippleAge, rippleStrength
  ipadTransform: vec4f,    // ipadCenter.xy, ipadCos, ipadSin
  ipadHalf: vec4f,         // screenHalf.xy, glassHalf.xy
  ipadBody: vec4f,         // bodyHalf.xy, screenCorner, glassCorner
  ipadSprite: vec4f,       // spriteHalf.xy, parallaxX, parallaxY
  ipadTilt: vec4f,         // tiltX, tiltY, ipadScale, ipadOpacity
  transition: vec4f,       // skyProgress, cloudRush, ascentZ, unused
  glow: vec4f,             // glowColor.rgb, glowStrength
  slide: vec4f,            // fitCur.xy, fitPrev.xy
  screenFlags: vec4f,      // hasCur, hasPrev, slideMix, slideDir
  screenStyle: vec4f,      // screenBrightness, wakeW, wakeH, ipadTexReady
  asciiGrid: vec4f,        // cols, rows, glyphCount, rampCount
  lens0Rect: vec4f,        // x, y, w, h (CSS px)
  lens0Style: vec4f,       // radius, bevelWidth, refractStrength, active
  lens1Rect: vec4f,        // x, y, w, h (CSS px)
  lens1Style: vec4f,       // radius, bevelWidth, refractStrength, active
  theme: vec4f,            // night, mediaInset, mediaBottom, flightEye (1 = real eye, 0 = classic zoom)
};
