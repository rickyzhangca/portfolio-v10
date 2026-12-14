import { describe, expect, it } from "vitest";
import {
  packReceiverProxies,
  queryReceiverProxies,
  RECEIVER_PROXIES_FLOATS,
} from "./desk-proxies";
import { makeProxy, makeRect } from "./desk-proxies-test-helpers";

describe("desk contact shadows", () => {
  const query = (caster: ReturnType<typeof makeProxy>) =>
    queryReceiverProxies(
      document.createElement("div"),
      2.8,
      240,
      360,
      { a: 1, b: 0, c: 0, d: 1 },
      makeRect(0, 0, 240, 360),
      1,
      { x: 900, y: 100 },
      280,
      [caster]
    );

  it("keeps a taller neighbour across a 4px gap regardless of paint order", () => {
    const folder = makeProxy({
      bottomZ: 12,
      cx: 364,
      halfW: 120,
      topZ: 15,
      zIndex: -1,
    });
    const behind = query(folder);
    expect(behind.proxies).toHaveLength(1);
    expect(query({ ...folder, zIndex: 1 })).toEqual(behind);
    expect(query({ ...folder, cx: 359 }).proxies).toHaveLength(0);
    expect(
      query({ ...folder, bottomZ: 2, topZ: 2.8, zIndex: 1 }).proxies
    ).toHaveLength(0);
    const glass = query({ ...folder, glass: true });
    expect(glass.key).not.toBe(behind.key);
    const data = new Float32Array(RECEIVER_PROXIES_FLOATS);
    packReceiverProxies(glass.proxies, data, 0);
    expect(data[11]).toBe(1);
  });

  it("rests a sheet close to its support but preserves its lift during a drag", () => {
    const sheet = makeProxy({ bottomZ: 2, topZ: 2.8, paper: true });
    const [resting] = query(sheet).proxies;
    expect(resting?.bottomZ).toBeCloseTo(3);
    expect(resting?.topZ).toBeCloseTo(3.8);
    const raised = query({ ...sheet, bottomZ: 28, topZ: 28.8 });
    expect(raised.proxies[0]?.bottomZ).toBe(28);
  });
});

describe("desk proxy entrance shadows", () => {
  it("casts intra-stack receiver shadows from higher-z covers onto lower-z cards without reversing", () => {
    const stackItem = document.createElement("div");
    stackItem.className = "canvas-entrance-item";
    stackItem.style.zIndex = "8";

    const coverFrame = document.createElement("div");
    coverFrame.dataset.repulsionCardId = "writing-cover";
    coverFrame.style.zIndex = "5";
    const coverEl = document.createElement("div");
    coverFrame.appendChild(coverEl);

    const cardFrame = document.createElement("div");
    cardFrame.dataset.repulsionCardId = "article-1";
    cardFrame.style.zIndex = "3";
    const cardEl = document.createElement("div");
    cardFrame.appendChild(cardEl);

    stackItem.append(coverFrame, cardFrame);

    const rect = makeRect(100, 100, 240, 340);
    const linear = { a: 1, b: 0, c: 0, d: 1 };
    const coverProxy = makeProxy({
      bottomZ: 12,
      causticB: 0.27,
      causticG: 0.64,
      causticR: 0.85,
      cx: 220,
      cy: 270,
      depth: 1.6,
      element: coverEl,
      halfH: 170,
      halfW: 120,
      itemRoot: stackItem,
      shape: "folder",
      topZ: 15,
      zIndex: 8,
    });
    const cardProxy = makeProxy({
      bottomZ: 4,
      cx: 228,
      cy: 270,
      depth: 1,
      element: cardEl,
      halfH: 162,
      halfW: 108,
      itemRoot: stackItem,
      shape: "box",
      topZ: 4.8,
      zIndex: 8,
    });

    // Cover casts onto the tucked card below it, with tight lip contact height.
    const ontoCard = queryReceiverProxies(
      cardEl,
      4.8,
      240,
      340,
      linear,
      rect,
      1,
      { x: 50, y: 200 },
      240,
      [coverProxy, cardProxy],
      1.6,
      // Intra-stack shadows stay active even when inter-item entrance is 0.
      () => 0
    );
    expect(ontoCard.proxies).toHaveLength(1);
    expect(ontoCard.proxies[0]?.shapeCode).toBe(1);
    expect(ontoCard.proxies[0]?.bounce).toBeUndefined();
    expect(ontoCard.proxies[0]?.bottomZ).toBeCloseTo(6.3, 4);
    expect(ontoCard.entrancePending).toBeUndefined();

    // Tucked card never casts upward onto the folder cover.
    const ontoCover = queryReceiverProxies(
      coverEl,
      15,
      240,
      340,
      linear,
      rect,
      1,
      { x: 50, y: 200 },
      240,
      [coverProxy, cardProxy]
    );
    expect(ontoCover.proxies).toHaveLength(0);
  });

  it("suppresses inter-item receiver shadows while entranceAlpha is below 1 and flags pending", () => {
    const receiverItem = document.createElement("div");
    receiverItem.className = "canvas-entrance-item";
    receiverItem.style.zIndex = "5";
    const receiver = document.createElement("div");
    receiverItem.appendChild(receiver);

    const casterItem = document.createElement("div");
    casterItem.className = "canvas-entrance-item";
    casterItem.style.zIndex = "10";
    const casterProxy = makeProxy({
      cx: 200,
      cy: 200,
      itemRoot: casterItem,
      zIndex: 10,
    });
    const rect = makeRect(100, 100, 240, 360);
    const linear = { a: 1, b: 0, c: 0, d: 1 };

    const waiting = queryReceiverProxies(
      receiver,
      12.8,
      240,
      360,
      linear,
      rect,
      1,
      { x: 50, y: 50 },
      240,
      [casterProxy],
      1.6,
      () => 0
    );
    expect(waiting.proxies).toHaveLength(0);
    expect(waiting.entrancePending).toBe(true);

    const midFade = queryReceiverProxies(
      receiver,
      12.8,
      240,
      360,
      linear,
      rect,
      1,
      { x: 50, y: 50 },
      240,
      [casterProxy],
      1.6,
      () => 0.4
    );
    expect(midFade.proxies).toHaveLength(1);
    expect(midFade.proxies[0]?.depthOpacity).toBeCloseTo(0.4, 4);
    expect(midFade.entrancePending).toBe(true);
  });
});
