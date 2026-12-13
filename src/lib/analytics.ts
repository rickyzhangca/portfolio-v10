// Event names constants
export const AnalyticsEvents = {
  EMAIL_COPY: "email_copy",
  EMAIL_OPEN: "email_open",
  PROJECT_LINK_CLICK: "project_link_click",
  RESUME_DOWNLOAD: "resume_download",
  MOSS_WORLD_OPEN: "moss_world_open",
  SOCIAL_LINK_CLICK: "social_link_click",
  RESUME_VIEW: "resume_view",
  ABOUT_VIEW: "about_view",
  MODAL_CLOSE: "modal_close",
  STACK_EXPAND: "stack_expand",
  STACK_CLOSE: "stack_close",
  CANVAS_REARRANGEMENT: "canvas_rearrangement",
  MACBOOK_ZOOM: "macbook_zoom",
  STREETMAP_TOGGLE: "streetmap_toggle",
  KEYBOARD_ESCAPE: "keyboard_escape",
  TIME_MACHINE_OPEN: "time_machine_open",
  TIME_MACHINE_VERSION_OPEN: "time_machine_version_open",
} as const;

// Extract event name value type
type AnalyticsEventName =
  (typeof AnalyticsEvents)[keyof typeof AnalyticsEvents];

// Type-safe properties for each event
interface AnalyticsEventProperties {
  email_copy: { success: boolean };
  email_open: { method: "mailto" };
  project_link_click: { project: string; method: "title" | "screen" };
  resume_download: Record<string, never>;
  moss_world_open: Record<string, never>;
  social_link_click: { platform: "github" | "linkedin" | "twitter" };
  resume_view: Record<string, never>;
  about_view: Record<string, never>;
  modal_close: {
    modal_type: "resume" | "about";
    close_method: "button" | "outside_click" | "keyboard";
  };
  stack_expand: { stack_type: string; item_count: number };
  stack_close: {
    stack_type: string | null;
    close_method: "close_button" | "keyboard" | "outside_click";
  };
  canvas_rearrangement: { items_moved: number };
  macbook_zoom: { direction: "in" | "out" };
  streetmap_toggle: { direction: "open" | "close" };
  keyboard_escape: {
    context: "modal" | "stack" | "macbook" | "streetmap";
  };
  time_machine_open: Record<string, never>;
  time_machine_version_open: { version: string };
}

// Safe tracking wrapper
export const track = <E extends AnalyticsEventName>(
  eventName: E,
  properties?: AnalyticsEventProperties[E]
) => {
  if (typeof window === "undefined") {
    return;
  }

  const { umami } = window as unknown as {
    umami?: { track: (e: string, p?: Record<string, unknown>) => void };
  };

  if (umami) {
    umami.track(eventName, properties);
  }
};

/** A project's outbound link, from Moss World's title or a tap on its screen. */
export const trackProjectLink = (project: string, method: "title" | "screen") =>
  track(AnalyticsEvents.PROJECT_LINK_CLICK, { method, project });
