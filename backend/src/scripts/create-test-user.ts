import "dotenv/config";
import { randomBytes } from "node:crypto";

import { pool } from "../config/database.js";
import { hashPassword } from "../config/security.js";

async function createTestUser(): Promise<void> {

  if (process.env.NODE_ENV !== "development") {
    throw new Error(
      "Test user creation is allowed only in development"
    );
  }

  const password = randomBytes(24).toString("hex");
  const passwordHash = await hashPassword(password);

  const client = await pool.connect();

  try {

    await client.query("BEGIN");

    // Find an active institution
    const tenantResult = await client.query(`
      SELECT tenant_id, tenant_name
      FROM identity.tenants
      WHERE status = 'ACTIVE'
      ORDER BY tenant_name
      LIMIT 1
    `);

    if (tenantResult.rows.length === 0) {
      throw new Error("No active institution found");
    }

    const tenant = tenantResult.rows[0];

    // Find the student role
    const roleResult = await client.query(`
      SELECT role_id
      FROM identity.roles
      WHERE role_name = 'STUDENT'
    `);

    if (roleResult.rows.length !== 1) {
      throw new Error("Student role not found");
    }

    const roleId = roleResult.rows[0].role_id;

    const email = "auth-test-student@example.test";

    // Create a temporary test account
    const userResult = await client.query(
      `
      INSERT INTO identity.users (
        tenant_id,
        first_name,
        last_name,
        email,
        password_hash,
        account_status,
        email_verified
      )
      VALUES ($1, $2, $3, $4, $5, 'ACTIVE', TRUE)
      RETURNING user_id, email
      `,
      [
        tenant.tenant_id,
        "Test",
        "Student",
        email,
        passwordHash
      ]
    );

    const user = userResult.rows[0];

    // Assign student role
    await client.query(
      `
      INSERT INTO identity.user_roles (
        user_id,
        role_id,
        scope_type,
        scope_id
      )
      VALUES ($1, $2, 'TENANT', $3)
      `,
      [
        user.user_id,
        roleId,
        tenant.tenant_id
      ]
    );

    await client.query("COMMIT");

    console.log("====================================");
    console.log(" LMS AUTHENTICATION TEST ACCOUNT");
    console.log("====================================");
    console.log("Status      : CREATED");
    console.log("User ID     :", user.user_id);
    console.log("Institution :", tenant.tenant_name);
    console.log("Role        : STUDENT");
    console.log("Email       :", user.email);
    console.log("Password    :", password);
    console.log("Hashing     : Argon2id");
    console.log("====================================");

  } catch (error) {

    await client.query("ROLLBACK");
    throw error;

  } finally {

    client.release();

  }
}

createTestUser()
  .catch((error) => {
    console.error("Test user creation failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });