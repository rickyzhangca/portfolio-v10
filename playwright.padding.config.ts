import config from "./playwright.config";

export default {
  ...config,
  use: { ...config.use, baseURL: "http://127.0.0.1:4187" },
  webServer: {
    command: "pnpm preview --host 127.0.0.1 --port 4187 --strictPort",
    url: "http://127.0.0.1:4187",
    reuseExistingServer: false,
  },
};
