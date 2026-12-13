import config from "./playwright.config";

const baseURL = "http://127.0.0.1:4185";
export default {
  ...config,
  use: { ...config.use, baseURL },
  webServer: {
    command: "pnpm preview --host 127.0.0.1 --port 4185 --strictPort",
    url: baseURL,
    reuseExistingServer: false,
  },
};
