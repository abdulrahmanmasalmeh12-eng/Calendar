import { defineConfig } from "vite";
import { createApiHandler } from "./server.js";

function addAccountApi(server) {
  server.middlewares.use(createApiHandler());
}

export default defineConfig({
  plugins: [{
    name: "classday-api",
    configureServer: addAccountApi,
    configurePreviewServer: addAccountApi
  }]
});
