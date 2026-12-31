import "dotenv/config";
import { Pool } from "pg";

export const pool = new Pool({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT || 5432),
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  max: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000
});

pool.on("error", (error) => {
  console.error("PostgreSQL error:", error.message);
});

export async function connectDatabase(): Promise<void> {
  const client = await pool.connect();

  try {
    const result = await client.query(`
      SELECT
        current_database() AS database_name,
        current_user AS database_user
    `);

    console.log("PostgreSQL connected successfully");
    console.log("Database:", result.rows[0].database_name);
    console.log("Database user:", result.rows[0].database_user);
  } finally {
    client.release();
  }
}