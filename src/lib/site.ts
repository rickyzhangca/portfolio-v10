export const SITE_URL = "https://rickyzhang.me";
export const SITE_NAME = "Ricky Zhang";
export const SITE_TITLE = "Ricky Zhang - Design Engineer";
export const SITE_DESCRIPTION = "I have fun designing";
export const SITE_IMAGE = {
  alt: "Ricky Zhang's portfolio: a lit desk of project folders for GitHub, Wealthsimple, Mintlify, RBC and Mosaic, beside an ID-9 contact card",
  height: 630,
  path: "/og.jpg",
  type: "image/jpeg",
  width: 1200,
} as const;

export const PROFILE_LINKS = {
  github: "https://github.com/rickyzhangca",
  linkedin: "https://www.linkedin.com/in/ricky-zhang/",
  x: "https://x.com/rickyrickyriri",
} as const;
export const X_HANDLE = "@rickyrickyriri";

export function absoluteUrl(path: string) {
  return `${SITE_URL}${path}`;
}

/** Schema.org author used by the home page and every article. */
export const PERSON_SCHEMA = {
  "@type": "Person",
  image: `${SITE_URL}/ricky.jpg`,
  jobTitle: "Design Engineer",
  name: SITE_NAME,
  sameAs: Object.values(PROFILE_LINKS),
  url: `${SITE_URL}/`,
} as const;
