import adminRoutes from "./modules/admin/admin.routes.js";
import communicationRoutes from "./modules/communication/communication.routes.js";
import facultySchoolRoutes from "./modules/school/faculty-school.routes.js";
import studentSchoolRoutes from "./modules/school/student-school.routes.js";
import revisionRoutes from "./modules/revision/revision.routes.js";
import reviewRoutes from "./modules/ai/review.routes.js";
import aiRoutes from "./modules/ai/ai.routes.js";
import gamificationRoutes from "./modules/gamification/gamification.routes.js";
import facultyRoutes from "./modules/faculty/faculty.routes.js";
import attemptRoutes from "./modules/assessment/attempt.routes.js";
import videoRoutes from "./modules/video/video.routes.js";
import assessmentRoutes from "./modules/assessment/assessment.routes.js";
import learningRoutes from "./modules/learning/learning.routes.js";
import academicRoutes from "./modules/academic/academic.routes.js";
import coreRoutes from "./modules/core/core.routes.js";
import pbacTestRoutes from "./modules/identity/routes/pbac-test.routes.js";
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
app.use("/api/v1/core", coreRoutes);
app.use("/api/v1/academic", academicRoutes);
app.use("/api/v1/admin", adminRoutes);
app.use("/api/v1/communication", communicationRoutes);
app.use("/api/v1/student-school", studentSchoolRoutes);
app.use("/api/v1/faculty-school", facultySchoolRoutes);
app.use("/api/v1/revision", revisionRoutes);
app.use("/api/v1/learning", learningRoutes);
app.use("/api/v1/assessment", assessmentRoutes);
app.use("/api/v1/ai/reviews", reviewRoutes);
app.use("/api/v1/ai", aiRoutes);
app.use("/api/v1/gamification", gamificationRoutes);
app.use("/api/v1/attempts", attemptRoutes);
app.use("/api/v1/faculty", facultyRoutes);
app.use("/api/v1/video", videoRoutes);

if (process.env.NODE_ENV === "development") {
  app.use("/api/v1/pbac-test", pbacTestRoutes);
}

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
















