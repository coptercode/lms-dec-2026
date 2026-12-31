import { pool } from "./database.js";

async function verifyDatabase(): Promise<void> {
  const schemas = [
    "identity",
    "school",
    "academic",
    "learning",
    "assessment",
    "progression",
    "assignment",
    "attendance",
    "communication",
    "ai_content",
    "billing",
    "analytics",
    "audit",
    "gamification"
  ];

  try {
    const database = await pool.query(`
      SELECT current_database() AS database_name
    `);

    const schemaResult = await pool.query(`
      SELECT COUNT(*)::int AS total
      FROM information_schema.schemata
      WHERE schema_name = ANY($1::text[])
    `, [schemas]);

    const tableResult = await pool.query(`
      SELECT COUNT(*)::int AS total
      FROM information_schema.tables
      WHERE table_schema = ANY($1::text[])
      AND table_type = 'BASE TABLE'
    `, [schemas]);

    const questionTypes = await pool.query(`
      SELECT COUNT(*)::int AS total
      FROM assessment.question_types
    `);

    const progression = await pool.query(`
      SELECT
        gamification.is_score_passed(
          70, 100, 70, TRUE
        ) AS exactly_70_passes,

        gamification.is_score_passed(
          70.01, 100, 70, TRUE
        ) AS above_70_passes
    `);

    const checks = [
      {
        component: "Database",
        expected: "lms_db",
        actual: database.rows[0].database_name
      },
      {
        component: "Total Schemas",
        expected: 14,
        actual: schemaResult.rows[0].total
      },
      {
        component: "Total Tables",
        expected: 162,
        actual: tableResult.rows[0].total
      },
      {
        component: "Question Types",
        expected: 29,
        actual: questionTypes.rows[0].total
      },
      {
        component: "Exactly 70% Passes",
        expected: false,
        actual: progression.rows[0].exactly_70_passes
      },
      {
        component: "70.01% Passes",
        expected: true,
        actual: progression.rows[0].above_70_passes
      }
    ];

    const results = checks.map((check) => ({
      ...check,
      status: check.expected === check.actual
        ? "PASS"
        : "FAIL"
    }));

    console.log("======================================");
    console.log(" ADVANCED LMS V6 DATABASE VERIFICATION");
    console.log("======================================");

    console.table(results);

    const passed = results.filter(
      (result) => result.status === "PASS"
    ).length;

    console.log(`TOTAL PASSED: ${passed}/${results.length}`);

    if (passed === results.length) {
      console.log("DATABASE VERIFICATION: PASSED");
    } else {
      console.log("DATABASE VERIFICATION: FAILED");
      process.exitCode = 1;
    }

  } catch (error) {
    console.error("Verification failed:", error);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

verifyDatabase();