import rbacTestRoutes from "./modules/identity/routes/rbac-test.routes.js";
import express from "express";
import helmet from "helmet";
import morgan from "morgan";

import { pool } from "./config/database.js";

import authRoutes from
  "./modules/identity/routes/auth.routes.js";

import { errorHandler } from
  "./middleware/error.middleware.js";


const app = express();

// Application security
app.disable("x-powered-by");
app.use(helmet());

// Request body parsing
app.use(express.json({ limit: "1mb" }));

app.use(
  express.urlencoded({
    extended: true,
    limit: "1mb"
  })
);

// Request logging without query parameters
morgan.token("safe-path", (req) =>
  (req.url ?? "").split("?")[0]
);

app.use(
  morgan(
    ":method :safe-path :status :response-time ms"
  )
);

// Home API
app.get("/", (_req, res) => {
  res.status(200).json({
    success: true,
    project: "Advanced LMS V6",
    message: "Backend server is running",
    version: "1.0.0"
  });
});

// Database health API
app.get("/api/v1/health", async (_req, res) => {
  try {
    await pool.query("SELECT 1");

    res.status(200).json({
      success: true,
      server: "Running",
      database: "Connected",
      timestamp: new Date().toISOString()
    });

  } catch {
    res.status(503).json({
      success: false,
      server: "Running",
      database: "Disconnected"
    });
  }
});

// Identity and authentication module
app.use("/api/v1/auth", authRoutes);

if (process.env.NODE_ENV === "development") {
  app.use("/api/v1/rbac-test", rbacTestRoutes);
}

// Unknown API endpoint handler
app.use((_req, res) => {
  res.status(404).json({
    success: false,
    message: "API endpoint not found"
  });
});

// Global error handler
app.use(errorHandler);

export default app;