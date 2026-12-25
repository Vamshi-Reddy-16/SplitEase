const dotenv = require("dotenv");

dotenv.config();

function parsePort(value) {
  const port = Number(value || 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("PORT must be an integer between 1 and 65535.");
  }
  return port;
}

function loadConfig() {
  const nodeEnv = process.env.NODE_ENV || "development";
  const mongodbUri = process.env.MONGODB_URI || "";

  if (nodeEnv === "production" && !mongodbUri) {
    throw new Error("MONGODB_URI is required in production.");
  }

  return {
    nodeEnv,
    port: parsePort(process.env.PORT),
    mongodbUri,
    skipDatabase: process.env.SKIP_DATABASE === "1",
    corsOrigins: (process.env.CORS_ORIGINS || "")
      .split(",")
      .map((origin) => origin.trim())
      .filter(Boolean),
  };
}

module.exports = { loadConfig };
