const mongoose = require("mongoose");
const { loadConfig } = require("./config");
const { createApp } = require("./app");

async function startServer() {
  try {
    const config = loadConfig();
    if (config.mongodbUri && !config.skipDatabase) {
      await mongoose.connect(config.mongodbUri);
      console.log("MongoDB connected successfully");
    } else {
      console.log("MongoDB not configured yet; running in setup mode");
    }

    const app = createApp({ config, mongoose });
    const server = app.listen(config.port, () => {
      console.log(`SplitEase running on port ${config.port}`);
    });
    const shutdown = async (signal) => {
      console.log(`${signal} received; shutting down.`);
      server.close(async () => {
        if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
        process.exit(0);
      });
    };
    process.once("SIGINT", () => shutdown("SIGINT"));
    process.once("SIGTERM", () => shutdown("SIGTERM"));
  } catch (error) {
    console.error("Startup failed:", error.message);
    process.exit(1);
  }
}

if (require.main === module) startServer();

module.exports = { startServer };
