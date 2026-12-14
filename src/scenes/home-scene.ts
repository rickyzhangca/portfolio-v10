import {
  funProjectsItem,
  streetmapItem,
  swagItem,
  timecarItem,
} from "./data/single-items-desk";
import { createHomeItems } from "./home-items";

export const initialItems = createHomeItems([
  streetmapItem,
  timecarItem,
  funProjectsItem,
  swagItem,
]);
