import { config } from "../backend/src/config.js";

export default {
  server: {
    host: config.host,
    port: config.ports.dev,
    strictPort: true,
    proxy: { "/api": "http://" + config.host + ":" + config.ports.console }
  }
};
