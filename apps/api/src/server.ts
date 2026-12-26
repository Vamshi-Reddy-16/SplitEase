import "dotenv/config";
import mongoose from "mongoose";
import { createApiApp } from "./app.js";
import { MemoryRepositories, mongoRepositories } from "./repositories.js";
import { MemoryAuthStore, mongoAuthStore } from "./auth.js";

const port = Number(process.env.PORT || 3001);
const demo = process.env.DEMO_MODE === "1";
const skipDatabase = process.env.SKIP_DATABASE === "1";
if (process.env.NODE_ENV === "production" && demo) throw new Error("DEMO_MODE is not allowed in production.");
const repositories = demo ? new MemoryRepositories(true) : skipDatabase ? new MemoryRepositories() : mongoRepositories;
const authStore = demo || skipDatabase ? new MemoryAuthStore() : mongoAuthStore;
const start = async () => {
  if (!demo && !skipDatabase) {
    if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI is required unless SKIP_DATABASE=1.");
    let lastError: unknown;
    for (let attempt = 1; attempt <= 10; attempt++) {
      try {
        await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 3000 });
        lastError = undefined;
        break;
      } catch (error) {
        lastError = error;
        if (attempt < 10) await new Promise((resolve) => setTimeout(resolve, 1000));
      }
    }
    if (lastError) throw lastError;
  }
  const app = createApiApp(
    repositories,
    (process.env.CORS_ORIGINS || `http://localhost:${port}`)
      .split(",")
      .map((value) => value.trim())
      .filter(Boolean),
    {
      authStore,
      authRequired: process.env.AUTH_REQUIRED !== "0",
      readiness: async () => {
        if (demo) return { status: "demo", mode: "demo-memory" };
        if (skipDatabase) return { status: "test", mode: "isolated-memory" };
        return mongoose.connection.readyState === 1
          ? { status: "ready", mode: "mongodb" }
          : { status: "not_ready", mode: "mongodb" };
      },
    }
  );
  const server = app.listen(port, () => console.log(`SplitEase API listening on ${port}${demo ? " (demo mode)" : ""}`));
  const shutdown = async () => {
    server.close();
    if (mongoose.connection.readyState) await mongoose.disconnect();
  };
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
};
start().catch((error) => {
  console.error(`API startup failed: ${error.name || "Error"}`);
  process.exit(1);
});
