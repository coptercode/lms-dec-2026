import { query } from "./db.js";
import { generateJoinCode } from "./security.js";

export const BOARDS = { stateboard: "Tamil Nadu State Board", cbse: "CBSE", icse: "ICSE" };
const subjects = (g) => (g <= 10 ? ["Maths", "Science"] : ["Maths", "Biology", "Physics", "Chemistry"]);

export async function seedBoardCourses() {
  for (const [board, name] of Object.entries(BOARDS))
    for (const g of [9, 10, 11, 12])
      for (const s of subjects(g)) {
        const code = `${board}-${g}-${s}`.toUpperCase();
        if ((await query("SELECT id FROM courses WHERE code = $1", [code])).rows[0]) continue;
        await query(
          "INSERT INTO courses (code, join_code, title, subject, grade_band, board, is_published) VALUES ($1,$2,$3,$4,$5,$6,1)",
          [code, generateJoinCode(6), `${s}, Class ${g} (${name})`, s, `Grade ${g}`, board]
        );
      }
  // accounts that existed before portals were added
  await query("UPDATE users SET board = 'stateboard' WHERE board = '' AND role <> 'admin' AND approval = 'approved'");
  const { rows } = await query("SELECT id FROM users WHERE role = 'student'");
  for (const u of rows) await enrollStudent(u.id);
}

// Put a student in exactly the courses of their syllabus and class
export async function enrollStudent(id) {
  const u = (await query("SELECT role, board, grade_level FROM users WHERE id = $1", [id])).rows[0];
  if (!u || u.role !== "student" || !u.board) return;
  await query(
    "DELETE FROM enrollments WHERE student_id = $1 AND course_id IN (SELECT id FROM courses WHERE board <> '' AND board <> $2)",
    [id, u.board]
  );
  await query(
    `INSERT INTO enrollments (course_id, student_id) SELECT c.id, $1 FROM courses c
     WHERE c.board = $2 AND c.grade_band = $3
     AND NOT EXISTS (SELECT 1 FROM enrollments e WHERE e.course_id = c.id AND e.student_id = $1)`,
    [id, u.board, u.grade_level]
  );
}
