import { afterEach, expect, it, vi } from "vitest";
import { decodeMossStill } from "./moss-world-still";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("keeps decoding off the image-element path and waits for the bitmap", async () => {
  const bitmap: ImageBitmap = { close: vi.fn(), height: 1800, width: 2664 };
  let finish: (value: ImageBitmap) => void = () => undefined;
  const decode = vi.fn(
    () =>
      new Promise<ImageBitmap>((resolve) => {
        finish = resolve;
      })
  );
  vi.stubGlobal("createImageBitmap", decode);
  const blob = new Blob(["image"]);
  const result = decodeMossStill(blob);
  const ready = vi.fn();
  result.then(ready);
  await Promise.resolve();
  expect(ready).not.toHaveBeenCalled();
  expect(decode).toHaveBeenCalledExactlyOnceWith(blob);
  finish(bitmap);
  await expect(result).resolves.toBe(bitmap);
});

it("decodes a temporary image when ImageBitmap is unavailable and revokes its URL", async () => {
  vi.stubGlobal("createImageBitmap", undefined);
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:moss");
  const revoke = vi
    .spyOn(URL, "revokeObjectURL")
    .mockImplementation(() => undefined);
  const decode = vi
    .spyOn(HTMLImageElement.prototype, "decode")
    .mockResolvedValue();
  const image = await decodeMossStill(new Blob(["image"]));
  expect(image).toBeInstanceOf(HTMLImageElement);
  expect(decode).toHaveBeenCalledOnce();
  expect(revoke).toHaveBeenCalledExactlyOnceWith("blob:moss");
});

it("reports a decode failure instead of presenting an unusable image", async () => {
  const error = new Error("Invalid image");
  vi.stubGlobal("createImageBitmap", vi.fn().mockRejectedValue(error));
  const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  await expect(decodeMossStill(new Blob())).resolves.toBeNull();
  expect(warn).toHaveBeenCalledWith(
    "Moss World could not decode a project image.",
    error
  );
});
