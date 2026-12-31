import "dotenv/config";
import app from "./app.js";
import {
  connectDatabase,
  pool
} from "./config/database.js";

const PORT = Number(process.env.PORT || 5000);
const HOST = process.env.HOST || "127.0.0.1";

async function startServer(): Promise<void> {
  try {
    await connectDatabase();

    app.listen(PORT, HOST, () => {
      console.log("====================================");
      console.log("   ADVANCED LMS V6 BACKEND SERVER");
      console.log("====================================");
      console.log("Server Status   : RUNNING");
      console.log("Database Status : CONNECTED");
      console.log("Backend Version : 1.0.0");
      console.log(`Server URL      : http://${HOST}:${PORT}`);
      console.log(`Health API      : http://${HOST}:${PORT}/api/v1/health`);
      console.log("====================================");
    });
  } catch (error) {
    console.error("Backend startup failed:", error);
    await pool.end();
    process.exit(1);
  }
}

startServer();