import {
  clampSlideIndex,
  type MossProjectSlide,
  stepStationIndex,
  wrapSlideIndex,
} from "@/lib/moss-project";
import { mossProjects } from "@/scenes/data/moss-projects";

export const getMossSlide = (projectIndex: number, indices: number[]) => {
  const project = mossProjects[projectIndex];
  return project?.slides[
    clampSlideIndex(indices[projectIndex] ?? 0, project.slides.length)
  ];
};

export const getMossStill = (slide: MossProjectSlide | undefined) =>
  slide?.kind === "image" ? slide.src : slide?.poster;

export const getNextMossStill = (
  projectIndex: number,
  slideIndex: number,
  slideIndices: number[]
) => {
  const project = mossProjects[projectIndex];
  if (project.slides.length > 1) {
    return getMossStill(
      project.slides[wrapSlideIndex(slideIndex + 1, project.slides.length)]
    );
  }
  const nextProject = stepStationIndex(projectIndex, 1, mossProjects.length);
  return getMossStill(getMossSlide(nextProject, slideIndices));
};

const firstStill = getMossStill(mossProjects[0].slides[0]);
let warmStill: Promise<Blob | null> | null = null;

export const loadMossStill = (
  src: string,
  priority: "auto" | "low"
): Promise<Blob | null> => {
  if (src === firstStill && warmStill) {
    return warmStill;
  }
  const ready = fetch(src, { priority })
    .then((response) => {
      if (!response.ok) {
        throw new Error(`Project image request failed: ${response.status}`);
      }
      return response.blob();
    })
    .catch((error: unknown) => {
      console.warn("Moss World could not load a project image.", error);
      return null;
    });
  if (src === firstStill) {
    warmStill = ready;
    ready.then((loaded) => {
      if (!loaded) {
        warmStill = null;
      }
    });
  }
  return ready;
};

export const warmFirstMossStill = () => {
  if (firstStill && typeof Image !== "undefined") {
    loadMossStill(firstStill, "auto");
  }
};

export const decodeMossStill = async (
  blob: Blob
): Promise<ImageBitmap | HTMLImageElement | null> => {
  let url: string | undefined;
  try {
    // The Blob overload decodes asynchronously; the HTMLImageElement overload
    // can synchronously materialize the full pixel buffer even after decode().
    if (typeof createImageBitmap === "function") {
      return await createImageBitmap(blob);
    }
    const image = new Image();
    image.decoding = "async";
    url = URL.createObjectURL(blob);
    image.src = url;
    await image.decode();
    return image;
  } catch (error) {
    console.warn("Moss World could not decode a project image.", error);
    return null;
  } finally {
    if (url) {
      URL.revokeObjectURL(url);
    }
  }
};
