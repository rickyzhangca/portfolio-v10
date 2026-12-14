import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { mossProjects } from "@/scenes/data/moss-projects";
import { MossWorld, warmMossWorld } from "./moss-world";
import { mockAnimatedRenderer } from "./moss-world-test-support";

const rendererMocks = vi.hoisted(() => ({
  createMossRenderer: vi.fn(),
  warmMossRenderer: vi.fn(),
}));

vi.mock("./moss-renderer", () => rendererMocks);
// happy-dom never upgrades NumberFlow's element; the year's roll is the
// browser's to check.
vi.mock("@number-flow/react", () => ({
  default: ({ value }: { value: number }) => <span>{value}</span>,
}));
vi.mock("./moss-sweep", () => ({
  captureDeskSnapshot: () => null,
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("warms one still, idles one more, and holds the GPU screen until the selected media is ready", async () => {
  const { renderer } = mockAnimatedRenderer(rendererMocks.createMossRenderer);
  const requests = new Map<string, (response: Response) => void>();
  const fetchStill = vi.fn(
    (src: string) =>
      new Promise<Response>((resolve) => requests.set(src, resolve))
  );
  vi.stubGlobal("fetch", fetchStill);
  const decode = vi.fn(
    async (_blob: Blob): Promise<ImageBitmap> => ({
      close: vi.fn(),
      height: 1800,
      width: 2664,
    })
  );
  vi.stubGlobal("createImageBitmap", decode);
  const resolveStill = async (src: string) => {
    const resolve = requests.get(src);
    if (!resolve) {
      throw new Error(`Missing still request: ${src}`);
    }
    await act(async () => resolve(new Response(new Blob(["image"]))));
    expect(decode).toHaveBeenLastCalledWith(expect.any(Blob));
    return await decode.mock.results.at(-1)?.value;
  };
  const stillRequests = () => fetchStill.mock.calls.map(([src]) => src);
  const videoSrc = vi
    .spyOn(HTMLMediaElement.prototype, "src", "set")
    .mockImplementation(() => undefined);
  const idleCallbacks: IdleRequestCallback[] = [];
  vi.stubGlobal("requestIdleCallback", (callback: IdleRequestCallback) =>
    idleCallbacks.push(callback)
  );
  vi.stubGlobal("cancelIdleCallback", vi.fn());
  const runIdle = () => {
    idleCallbacks.shift()?.({ didTimeout: false, timeRemaining: () => 20 });
  };
  const fpsr = mossProjects[0].slides[0].src;
  const fprints = mossProjects[1].slides[0].src;
  const [slides] = mossProjects[8].slides;
  if (slides.kind !== "video" || !slides.poster) {
    throw new Error("The Slides project needs a video poster");
  }

  warmMossWorld();
  expect(rendererMocks.warmMossRenderer).toHaveBeenCalledOnce();
  expect(stillRequests()).toEqual([fpsr]);

  render(<MossWorld initialIndex={0} onRequestClose={vi.fn()} />);
  await waitFor(() => expect(renderer.resize).toHaveBeenCalled());
  expect(stillRequests()).toEqual([fpsr]);
  const firstFrame = await resolveStill(fpsr);
  expect(renderer.setActiveMedia).toHaveBeenLastCalledWith(
    expect.objectContaining({ image: firstFrame }),
    null
  );

  runIdle();
  expect(stillRequests()).toEqual([fpsr, fprints]);
  expect(videoSrc).not.toHaveBeenCalled();

  const slidesButton = screen.getByRole("button", { name: "Slides" });
  fireEvent.focus(slidesButton);
  expect(stillRequests()).toEqual([fpsr, fprints, slides.poster]);
  expect(videoSrc).not.toHaveBeenCalled();
  expect(slidesButton.getAttribute("aria-current")).toBeNull();

  vi.mocked(renderer.setActiveMedia).mockClear();
  fireEvent.click(slidesButton);
  expect(videoSrc).toHaveBeenCalledExactlyOnceWith(slides.src);
  expect(slidesButton.getAttribute("aria-current")).toBe("true");
  expect(renderer.setActiveMedia).not.toHaveBeenCalled();

  const poster = await resolveStill(slides.poster);
  expect(renderer.setActiveMedia).toHaveBeenLastCalledWith(
    expect.objectContaining({ image: poster }),
    expect.objectContaining({ image: firstFrame })
  );
});
