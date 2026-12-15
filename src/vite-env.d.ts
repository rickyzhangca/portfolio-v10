/// <reference types="vite/client" />

declare module "*.wgsl?shader" {
  const source: string;
  export default source;
}

declare module "*.wgsl?receiver" {
  const source: string;
  export default source;
  export const RIG_OFFSET: number;
  export const CASTERS_OFFSET: number;
  export const UNIFORM_FLOATS: number;
}

declare module "*.md?raw" {
  const content: string;
  export default content;
}
