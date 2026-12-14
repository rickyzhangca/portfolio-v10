import { describe, expect, it } from "vitest";
import { REST_LOCAL_POSE } from "@/lib/plane-flight";
import {
  type DeskProxy,
  MAX_RECEIVER_PROXIES,
  PROXY_FLOATS,
  packReceiverProxies,
  queryReceiverProxies,
  RECEIVER_PROXIES_FLOATS,
} from "./desk-proxies";
import { makeProxy, makeRect } from "./desk-proxies-test-helpers";
import { planeShadowOutline } from "./plane-shadow-outline";

const receiver = document.createElement("div");
const query = (proxy: DeskProxy, x: number, y: number) =>
  queryReceiverProxies(
    receiver,
    2,
    24,
    24,
    { a: 1, b: 0, c: 0, d: 1 },
    makeRect(x, y, 24, 24),
    1,
    { x: 0, y: 200 },
    240,
    [proxy]
  );

describe("silhouette shadows", () => {
  it("keeps the open space beside a wing and rejects a sheet laid on the wing", () => {
    const outline = planeShadowOutline(
      { activeVariant: "arrowhead", foldProgress: 1, pose: REST_LOCAL_POSE },
      "folded"
    );
    const plane = makeProxy({
      bottomZ: 0,
      cx: 200,
      cy: 200,
      halfH: outline.halfH,
      halfW: outline.halfW,
      outline,
      planeOwned: false,
      shape: "plane",
      zIndex: -1,
    });
    expect(query(plane, 160, 190).proxies).toHaveLength(0);
    const beside = query(plane, 296, 137);
    expect(beside.proxies).toHaveLength(1);
    const buffer = new Float32Array(RECEIVER_PROXIES_FLOATS);
    packReceiverProxies(beside.proxies, buffer, 0);
    const start = PROXY_FLOATS * MAX_RECEIVER_PROXIES;
    expect(buffer.slice(start, start + outline.spans.length)).toEqual(
      outline.spans
    );
    expect(query({ ...plane, zIndex: 1 }, 296, 137).proxies).toHaveLength(0);
  });

  it("never doubles a car's own canvas shadow and invalidates a changed profile", () => {
    const spans = new Float32Array(64);
    for (let i = 0; i < spans.length; i += 2) {
      spans[i] = -0.8;
      spans[i + 1] = 0.8;
    }
    const outline = { cx: 0, cy: 0, key: "body", spans };
    const car = makeProxy({ outline, planeOwned: false, shape: "car" });
    expect(query(car, 234, 150).proxies).toHaveLength(0);
    const behind = { ...car, zIndex: -1 };
    const hit = query(behind, 234, 150);
    expect(hit.proxies).toHaveLength(1);
    expect(
      query({ ...behind, outline: { ...outline, key: "new" } }, 234, 150).key
    ).not.toBe(hit.key);
  });
});
