import cors from "cors";
import express from "express";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { env } from "./config/env.js";
import { pgPool, verifyPostgresConnection } from "./config/pg.js";
import { mongoClient } from "./config/mongo.js";
import apiRouter from "./routes/api.js";
import adminRouter from "./routes/admin.routes.js";
import opportunityRouter from "./routes/opportunity.routes.js";
import seekerRouter from "./routes/seeker.routes.js";
import organizationRouter from "./routes/organization.routes.js";
import assistantRouter from "./routes/assistant.routes.js";

const app = express();
app.get("/favicon.ico", (_req, res) => res.status(204).end());
const allowedClientOrigin = env.CLIENT_URL
  ? new URL(env.CLIENT_URL).origin
  : undefined;
app.use(
  cors({
    origin:
      env.NODE_ENV === "production" ? (allowedClientOrigin ?? false) : true,
    credentials: true,
    allowedHeaders: ["Content-Type", "Authorization"],
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  }),
);
app.use(express.json({ limit: "1mb" }));
app.use("/api/admin", adminRouter);
app.use("/api/opportunities", opportunityRouter);
app.use("/api/seeker", seekerRouter);
app.use("/api/org", organizationRouter);
app.use("/api/assistant", assistantRouter);
app.use("/api", apiRouter);

if (env.NODE_ENV === "production") {
  const serverDirectory = path.dirname(fileURLToPath(import.meta.url));
  const clientDist = path.resolve(serverDirectory, "../../client/dist");
  const clientIndexPath = path.join(clientDist, "index.html");
  if (fs.existsSync(clientIndexPath)) {
    app.use(express.static(clientDist));
    app.get("*splat", (_req, res) => {
      res.sendFile(clientIndexPath);
    });
  } else {
    app.get("*splat", (_req, res) =>
      res.status(404).json({ message: "Route not found" }),
    );
  }
}

async function startServer() {
  try {
    await verifyPostgresConnection(4, 2_000);
  } catch (error) {
    console.error("PostgreSQL startup connection failed after retries:", error);
    process.exitCode = 1;
    await pgPool?.end();
    return;
  }

  const server = app.listen(env.PORT, () => {
    console.log(`TrueStep server listening on port ${env.PORT}`);
  });

  async function shutdown() {
    server.close();
    await pgPool?.end();
    await mongoClient?.close();
    process.exit(0);
  }

  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}

void startServer();
