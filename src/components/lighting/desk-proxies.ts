export { readItemZIndex } from "./desk-proxies-order";
export { queryReceiverProxies } from "./desk-proxies-receivers";
export type { DeskProxiesCamera } from "./desk-proxies-state";
export {
  followDeskProxiesCamera,
  getDeskProxies,
  getLiveCasterHeight,
  getRegisteredDeskCasters,
  isDeskShadowPlaneReady,
  registerDeskCaster,
  setDeskProxies,
  setDeskShadowPlaneReady,
  setLiveCasterHeight,
} from "./desk-proxies-state";
export type {
  DeskCasterKind,
  DeskCasterState,
  DeskProxy,
  LocalShadowProxy,
  ReceiverShadowQuery,
} from "./desk-proxies-types";
export {
  DEFAULT_GLASS_CAUSTIC,
  EMPTY_RECEIVER_SHADOWS,
  LAMP_CAUSTIC_ATTRIBUTE,
  MAX_RECEIVER_PROXIES,
  PROXY_FLOATS,
  parseCausticColor,
  RECEIVER_PROXIES_FLOATS,
} from "./desk-proxies-types";
export { packReceiverProxies } from "./receiver-shadows";
