import fibreUrl from "@/assets/desk/oak-fibres.webp?no-inline";
import roomUrl from "@/assets/desk/oak-room.webp?no-inline";
import oakUrl from "@/assets/desk/white-oak.webp?no-inline";
import { createMipmappedTexture } from "./gpu";
import { loadLampBitmap } from "./lamp-bitmap";

// Only the plane owns the maps. Receivers borrow views on the same device.
interface OakViews {
  room: GPUTextureView;
  stock: GPUTextureView;
}
const views = new WeakMap<GPUDevice, OakViews>();

export const oakBindings = (
  device: GPUDevice,
  pipeline: GPURenderPipeline,
  entries: GPUBindGroupEntry[],
  placeholder: GPUTextureView,
  bindings: { room?: number; stock?: number }
) => {
  const neutral = { room: placeholder, stock: placeholder };
  const cache = new WeakMap<OakViews, GPUBindGroup>();
  return (oak: boolean) => {
    const maps = oak ? views.get(device) : neutral;
    if (!maps) {
      throw new Error("Active oak desk has no maps for this device");
    }
    let group = cache.get(maps);
    if (!group) {
      const resources = [...entries];
      for (const key of ["room", "stock"] as const) {
        const binding = bindings[key];
        if (binding !== undefined) {
          resources.push({ binding, resource: maps[key] });
        }
      }
      group = device.createBindGroup({
        entries: resources,
        layout: pipeline.getBindGroupLayout(0),
      });
      cache.set(maps, group);
    }
    return group;
  };
};

export const loadOakMaps = async (device: GPUDevice, signal: AbortSignal) => {
  const load = async (url: string) => {
    const bitmap = await loadLampBitmap(
      url,
      { colorSpaceConversion: "none" },
      signal
    );
    // Only the stock is minified. Fibre and studio probes always sample LOD 0.
    return createMipmappedTexture(
      device,
      bitmap,
      url === oakUrl ? undefined : 1
    );
  };
  const [stock, fibres, room] = await Promise.allSettled([
    load(oakUrl),
    load(fibreUrl),
    load(roomUrl),
  ]);
  let owned: OakViews | undefined;
  const destroy = () => {
    if (owned && views.get(device) === owned) {
      views.delete(device);
    }
    for (const result of [stock, fibres, room]) {
      if (result.status === "fulfilled") {
        result.value.destroy();
      }
    }
  };
  if (stock.status === "rejected") {
    destroy();
    throw stock.reason;
  }
  if (fibres.status === "rejected") {
    destroy();
    throw fibres.reason;
  }
  if (room.status === "rejected") {
    destroy();
    throw room.reason;
  }
  if (!signal.aborted) {
    owned = { stock: stock.value.createView(), room: room.value.createView() };
    views.set(device, owned);
  }
  return {
    destroy,
    fibres: fibres.value,
    room: room.value,
    stock: stock.value,
  };
};
