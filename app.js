const express = require("express");
const cors = require("cors");
const path = require("path");
const { createGroupsRouter } = require("./routes/groups");
const { createExpensesRouter } = require("./routes/expenses");

function createApp({ config, mongoose, groupModel, expenseModel } = {}) {
  const app = express();
  const settings = config || { corsOrigins: [] };

  app.disable("x-powered-by");
  app.use((req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "SAMEORIGIN");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("Permissions-Policy", "geolocation=(), microphone=(), camera=()");
    next();
  });
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || settings.corsOrigins.includes(origin)) return callback(null, true);
        return callback(new Error("Origin is not allowed by CORS."));
      },
    })
  );
  app.use(express.json({ limit: "100kb" }));
  app.use(express.static(path.join(__dirname, "public"), { index: "index.html" }));
  app.use("/api/groups", createGroupsRouter(groupModel));
  app.use("/api/expenses", createExpensesRouter(groupModel, expenseModel));

  app.get("/api/health", (req, res) => res.json({ success: true, status: "ok" }));
  app.get("/api/ready", (req, res) => {
    const databaseReady = !mongoose || mongoose.connection.readyState === 1;
    res
      .status(databaseReady ? 200 : 503)
      .json({ success: databaseReady, database: databaseReady ? "ready" : "unavailable" });
  });

  app.use((req, res) => res.status(404).json({ message: "Not found." }));
  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    if (error instanceof SyntaxError && error.status === 400 && "body" in error) {
      return res.status(400).json({ message: "Malformed JSON request." });
    }
    const status = error.message === "Origin is not allowed by CORS." ? 403 : 500;
    return res.status(status).json({ message: status === 403 ? error.message : "Internal server error." });
  });
  return app;
}

module.exports = { createApp };
