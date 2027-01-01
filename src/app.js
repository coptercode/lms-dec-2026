const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const env = require('./config/env');
const prisma = require('./config/prisma');
const { apiLimiter } = require('./middleware/rateLimit');
const requestId = require('./middleware/requestId');
const errorHandler = require('./middleware/errorHandler');

const authRoutes = require('./modules/auth/auth.routes');
const { boardsRouter, examPatternsRouter } = require('./modules/boards/boards.routes');
const { schoolsRouter, platformSettingsRouter } = require('./modules/schools/schools.routes');
const usersRoutes = require('./modules/users/users.routes');
const privacyRoutes = require('./modules/privacy/privacy.routes');
const invitationsRoutes = require('./modules/invitations/invitations.routes');
const academicsRoutes = require('./modules/academics/academics.routes');
const curriculumRoutes = require('./modules/curriculum/curriculum.routes');
const subjectCatalogRoutes = require('./modules/subject-catalog/subjectCatalog.routes');
const importsRoutes = require('./modules/imports/imports.routes');
const studyMaterialsRoutes = require('./modules/study-materials/studyMaterials.routes');
const contentAssignmentsRoutes = require('./modules/content-assignments/contentAssignments.routes');
const contentProgressRoutes = require('./modules/content-progress/contentProgress.routes');
const lessonPlansRoutes = require('./modules/lesson-plans/lessonPlans.routes');
const aiVideosRoutes = require('./modules/ai-videos/aiVideos.routes');
const aiTutorRoutes = require('./modules/ai-tutor/aiTutor.routes');
const assessmentsRoutes = require('./modules/assessments/assessments.routes');
const questionBankRoutes = require('./modules/question-bank/questionBank.routes');
const attemptsRoutes = require('./modules/attempts/attempts.routes');
const progressionRoutes = require('./modules/progression/progression.routes');
const assignmentsRoutes = require('./modules/assignments/assignments.routes');
const schedulingRoutes = require('./modules/scheduling/scheduling.routes');
const attendanceRoutes = require('./modules/attendance/attendance.routes');
const leaveRequestsRoutes = require('./modules/leave-requests/leaveRequests.routes');
const remindersRoutes = require('./modules/reminders/reminders.routes');
const communicationRoutes = require('./modules/communication/communication.routes');
const { notificationsRouter, auditLogsRouter } = require('./modules/notifications/notifications.routes');
const billingRoutes = require('./modules/billing/billing.routes');
const analyticsRoutes = require('./modules/analytics/analytics.routes');
const filesRoutes = require('./modules/files/files.routes');

const app = express();

if (env.trustProxy) {
  app.set('trust proxy', 1);
}

const allowedOrigins = env.corsOrigin
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

const corsOptions =
  env.corsOrigin && env.corsOrigin !== '*'
    ? {
        origin: allowedOrigins,
        exposedHeaders: ['Content-Range', 'Accept-Ranges', 'Content-Length', 'Content-Disposition'],
      }
    : env.nodeEnv === 'production'
      ? { origin: false }
      : {
          exposedHeaders: ['Content-Range', 'Accept-Ranges', 'Content-Length', 'Content-Disposition'],
        };

app.use(requestId);
app.use(helmet());
app.use(cors(corsOptions));
app.use('/api/v1/files/upload', express.json({ limit: '15mb' }));
app.use('/api/v1/imports', express.json({ limit: '10mb' }));
app.use(express.json({ limit: '1mb' }));
app.use('/api/v1', apiLimiter);

app.get('/api/v1/health', async (req, res, next) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ success: true, status: 'ok', database: 'connected' });
  } catch (err) {
    next(err);
  }
});

app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/boards', boardsRouter);
app.use('/api/v1/exam-patterns', examPatternsRouter);
app.use('/api/v1/schools', schoolsRouter);
app.use('/api/v1/platform-settings', platformSettingsRouter);
app.use('/api/v1/users', usersRoutes);
app.use('/api/v1/privacy', privacyRoutes);
app.use('/api/v1/invitations', invitationsRoutes);
app.use('/api/v1/academics', academicsRoutes);
app.use('/api/v1/curriculum', curriculumRoutes);
app.use('/api/v1/subject-catalog', subjectCatalogRoutes);
app.use('/api/v1/imports', importsRoutes);
app.use('/api/v1/study-materials', studyMaterialsRoutes);
app.use('/api/v1/content-assignments', contentAssignmentsRoutes);
app.use('/api/v1/content-progress', contentProgressRoutes);
app.use('/api/v1/lesson-plans', lessonPlansRoutes);
app.use('/api/v1/ai-videos', aiVideosRoutes);
app.use('/api/v1/ai-tutor', aiTutorRoutes);
app.use('/api/v1/assessments', assessmentsRoutes);
app.use('/api/v1/question-bank', questionBankRoutes);
app.use('/api/v1/attempts', attemptsRoutes);
app.use('/api/v1/progression', progressionRoutes);
app.use('/api/v1/assignments', assignmentsRoutes);
app.use('/api/v1/scheduling', schedulingRoutes);
app.use('/api/v1/attendance', attendanceRoutes);
app.use('/api/v1/leave-requests', leaveRequestsRoutes);
app.use('/api/v1/reminders', remindersRoutes);
app.use('/api/v1/communication', communicationRoutes);
app.use('/api/v1/notifications', notificationsRouter);
app.use('/api/v1/audit-logs', auditLogsRouter);
app.use('/api/v1/billing', billingRoutes);
app.use('/api/v1/analytics', analyticsRoutes);
app.use('/api/v1/files', filesRoutes);

app.use((req, res) => {
  res.status(404).json({ success: false, error: 'Route not found' });
});

app.use(errorHandler);

module.exports = app;
