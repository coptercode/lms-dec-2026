import { pool } from "./database.js";

async function inspectIdentity(): Promise<void> {
  try {
    console.log("========================================");
    console.log(" ADVANCED LMS - IDENTITY SCHEMA");
    console.log("========================================");

    const tables = await pool.query(`
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = 'identity'
      AND table_type = 'BASE TABLE'
      ORDER BY table_name
    `);

    console.log("\nIDENTITY TABLES");
    console.table(tables.rows);

    for (const table of tables.rows) {
      const columns = await pool.query(`
        SELECT
          column_name,
          data_type,
          is_nullable,
          column_default
        FROM information_schema.columns
        WHERE table_schema = 'identity'
        AND table_name = $1
        ORDER BY ordinal_position
      `, [table.table_name]);

      console.log(`\nTABLE: identity.${table.table_name}`);
      console.table(columns.rows);
    }

    const constraints = await pool.query(`
      SELECT
        c.relname AS table_name,
        con.conname AS constraint_name,
        pg_get_constraintdef(con.oid) AS definition
      FROM pg_constraint con
      JOIN pg_class c
        ON c.oid = con.conrelid
      JOIN pg_namespace n
        ON n.oid = c.relnamespace
      WHERE n.nspname = 'identity'
      ORDER BY c.relname, con.conname
    `);

    console.log("\nIDENTITY CONSTRAINTS");
    console.table(constraints.rows);

    const roles = await pool.query(`
      SELECT role_id, role_name
      FROM identity.roles
      ORDER BY role_name
    `);

    console.log("\nAVAILABLE USER ROLES");
    console.table(roles.rows);

    const security = await pool.query(`
      SELECT
        current_user AS database_user,
        rolsuper AS is_superuser,
        rolbypassrls AS bypasses_rls
      FROM pg_roles
      WHERE rolname = current_user
    `);

    console.log("\nDATABASE ACCOUNT SECURITY");
    console.table(security.rows);

    const rls = await pool.query(`
      SELECT
        tablename,
        rowsecurity AS rls_enabled
      FROM pg_tables
      WHERE schemaname = 'identity'
      ORDER BY tablename
    `);

    console.log("\nROW LEVEL SECURITY");
    console.table(rls.rows);

    console.log("========================================");
    console.log("IDENTITY INSPECTION COMPLETED");
    console.log("========================================");

  } catch (error) {
    console.error("Identity inspection failed:", error);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

inspectIdentity();