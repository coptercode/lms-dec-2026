import fs from "node:fs/promises";
import path from "node:path";
import { query, getSetting, setSetting } from "./db.js";
import { hashPassword, sha256Hex } from "./security.js";
import { logAudit } from "./audit.js";
import { UPLOAD_DIR } from "./config.js";

const DEFAULT_SETTINGS = {
  lockout_threshold: "5",
  lockout_minutes: "15",
  require_mfa_privileged: "false",
  allow_self_registration: "true",
  session_ttl_hours: "24",
  max_upload_mb_student: "5",
  max_upload_mb_teacher: "10",
};

export async function ensureSecurityDefaults() {
  for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) {
    const cur = await getSetting(k, null);
    if (cur === null) await setSetting(k, v, null);
  }
}

export async function seedIfEmpty() {
  await ensureSecurityDefaults();
  const { rows } = await query("SELECT COUNT(*) AS cnt FROM users");
  if (Number(rows[0]?.cnt || 0) > 0) return;

  console.log("[SEED] Seeding CurioVault LMS Grades 9-12 demo environment...");

  const today = new Date().toISOString().slice(0, 10);
  const adminHash = await hashPassword("AdminVault#2026");
  const mayaHash = await hashPassword("TeachSci#2026");
  const rohanHash = await hashPassword("TeachTech#2026");
  const ananyaHash = await hashPassword("LearnBio#2026");
  const kabirHash = await hashPassword("LearnCode#2026");

  const insertUser = async (email, fullName, passwordHash, role, grade, color, xp, streak) => {
    await query(
      `INSERT INTO users (email, full_name, password_hash, role, grade_level, avatar_color, xp, streak_days, last_active_date)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [email, fullName, passwordHash, role, grade, color, xp, streak, today]
    );
    const res = await query("SELECT id FROM users WHERE email = $1", [email]);
    return res.rows[0].id;
  };

  const adminId = await insertUser("admin@curiovault.edu", "Dr. Meera Nair", adminHash, "admin", "Staff", "#0f172a", 0, 12);
  const mayaId = await insertUser("maya.patel@curiovault.edu", "Prof. Maya Patel", mayaHash, "teacher", "Faculty", "#0d9488", 0, 8);
  const rohanId = await insertUser("rohan.verma@curiovault.edu", "Prof. Rohan Verma", rohanHash, "teacher", "Faculty", "#1d4ed8", 0, 6);
  const ananyaId = await insertUser("ananya.s@curiovault.edu", "Ananya Sharma", ananyaHash, "student", "Grade 10", "#ea580c", 420, 7);
  const kabirId = await insertUser("kabir.m@curiovault.edu", "Kabir Mehta", kabirHash, "student", "Grade 11", "#0284c7", 310, 4);

  const insertCourse = async (code, joinCode, title, subtitle, description, subject, gradeBand, cover, accent, teacherId) => {
    await query(
      `INSERT INTO courses (code, join_code, title, subtitle, description, subject, grade_band, cover_image, accent_color, teacher_id, is_published)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,1)`,
      [code, joinCode, title, subtitle, description, subject, gradeBand, cover, accent, teacherId]
    );
    const res = await query("SELECT id FROM courses WHERE code = $1", [code]);
    return res.rows[0].id;
  };

  const bioId = await insertCourse(
    "BIO-101", "BIO101",
    "Living Earth: Cells to Photosynthesis",
    "Discover how tiny leaves power an entire planet.",
    "Explore cellular biology, chlorophyll chemistry, energy transformations, and ecosystems through visual lessons, podcasts, and hands-on lab reflections.",
    "Biology", "Grades 9–10", "/images/course-biology.jpg", "#0d9488", mayaId
  );

  const phyId = await insertCourse(
    "PHY-202", "PHY202",
    "Motion, Light & Quantum Sparks",
    "Why rainbows bend, pendulums swing, and orbits hold.",
    "Master optics, refraction, Newton's laws, and wave behavior with everyday analogies and interactive video explainers.",
    "Physics", "Grades 10–11", "/images/course-physics.jpg", "#1d4ed8", rohanId
  );

  const csId = await insertCourse(
    "CS-303", "SEC303",
    "Code, Algorithms & Cyber Defense",
    "Think like a builder. Protect like a security engineer.",
    "Learn binary trees, password hashing, encryption, CSRF/XSS defense, and safe web engineering designed for ambitious Grades 11–12 innovators.",
    "Computer Science", "Grades 11–12", "/images/course-cs.jpg", "#0f766e", rohanId
  );

  const hisId = await insertCourse(
    "HIS-104", "HIS104",
    "World Crossroads & Scientific Revolutions",
    "How ancient trade routes carried ideas that changed science.",
    "Journey along the Silk Road, explore the House of Wisdom, and trace how astrolabes, printing presses, and global curiosity shaped modern knowledge.",
    "History", "Grades 9–12", "/images/course-history.jpg", "#d97706", mayaId
  );

  // Enroll both students in first 3 courses; Ananya also in History so Join Code can be tested by Kabir!
  for (const [cid, sid] of [
    [bioId, ananyaId], [phyId, ananyaId], [csId, ananyaId], [hisId, ananyaId],
    [bioId, kabirId], [phyId, kabirId], [csId, kabirId],
  ]) {
    await query("INSERT INTO enrollments (course_id, student_id) VALUES ($1,$2)", [cid, sid]);
  }

  const addModule = async (courseId, title, summary, pos) => {
    await query("INSERT INTO modules (course_id, title, summary, position) VALUES ($1,$2,$3,$4)", [courseId, title, summary, pos]);
    const res = await query("SELECT id FROM modules WHERE course_id = $1 AND position = $2 ORDER BY id DESC LIMIT 1", [courseId, pos]);
    return res.rows[0].id;
  };

  const addLesson = async (moduleId, courseId, title, content, funFact, takeaways, mins, pos) => {
    await query(
      `INSERT INTO lessons (module_id, course_id, title, content, fun_fact, key_takeaways_json, est_minutes, position)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [moduleId, courseId, title, content, funFact, JSON.stringify(takeaways), mins, pos]
    );
    const res = await query("SELECT id FROM lessons WHERE module_id = $1 AND position = $2 ORDER BY id DESC LIMIT 1", [moduleId, pos]);
    return res.rows[0].id;
  };

  // Biology modules & lessons
  const bioM1 = await addModule(bioId, "Module 1: Solar-Powered Life", "How green cells turn light into usable chemical energy.", 1);
  const bioL1 = await addLesson(
    bioM1, bioId, "How Photosynthesis Feeds the World",
    "Photosynthesis is the process by which green plants make their own food. It takes place mainly in the leaves inside microscopic organelles called chloroplasts. Plants absorb sunlight using a green pigment called chlorophyll, draw water from their roots, and take in carbon dioxide through tiny pores called stomata. Inside the leaf, solar energy powers a chemical reaction that produces glucose as food for the plant and releases oxygen into the air. Nearly every food chain on Earth depends on this quiet, solar-powered factory.",
    "One mature oak tree releases enough oxygen in a single day to support up to 4 people — and it runs purely on rainwater, air, and sunlight!",
    ["Chlorophyll absorbs light energy mainly in blue and red wavelengths.", "Equation: 6CO₂ + 6H₂O + Sunlight → C₆H₁₂O₆ + 6O₂.", "Oxygen is released as a life-saving byproduct through stomata."],
    12, 1
  );
  await addLesson(
    bioM1, bioId, "Inside the Leaf: Stomata & Chloroplasts",
    "If you zoom into a green leaf under a microscope, you find a bustling miniature city. Guard cells act like smart automatic doors around stomata pores, opening to invite carbon dioxide in and closing during hot afternoons to prevent water loss. Inside mesophyll cells, stacked green disks called thylakoids capture photons of sunlight and convert them into chemical energy carriers (ATP and NADPH). Those energy packets drive the Calvin Cycle, assembling carbon atoms into glucose molecules.",
    "Leaves look green because chlorophyll reflects green light instead of absorbing it — green is actually the color the plant rejects!",
    ["Guard cells balance CO₂ intake with water conservation.", "Thylakoids run light-dependent reactions; the stroma runs the Calvin Cycle.", "Cacti keep stomata closed all day to survive desert heat."],
    10, 2
  );

  // Physics modules & lessons
  const phyM1 = await addModule(phyId, "Module 1: Light, Prisms & Waves", "Discover how light bends, splits, and illuminates the universe.", 1);
  const phyL1 = await addLesson(
    phyM1, phyId, "Refraction & Why Rainbows Split",
    "White sunlight looks simple, yet it hides every color of the visible spectrum traveling together. When a beam of light passes from air into glass or water, it slows down and bends — a phenomenon called refraction. Shorter wavelengths like violet bend more sharply than longer wavelengths like red. A glass prism spreads those colors apart into a glowing rainbow. The exact same physics happens inside millions of floating raindrops after a monsoon shower!",
    "No two people ever see the exact same rainbow — each rainbow is formed by a unique set of raindrops aligned specifically with your eyes!",
    ["Refraction occurs because light changes speed between media.", "Violet light refracts more strongly than red light.", "Snell's Law links angle of incidence, angle of refraction, and refractive index."],
    14, 1
  );

  // CS & Security modules & lessons
  const csM1 = await addModule(csId, "Module 1: Foundations of Cyber Defense", "Real-world security principles powering modern platforms like CurioVault.", 1);
  const csL1 = await addLesson(
    csM1, csId, "The CIA Triad & Defense in Depth",
    "Every trusted digital system — from hospital records to school Learning Management Systems — rests on three pillars called the CIA Triad: Confidentiality, Integrity, and Availability. Confidentiality keeps private student uploads visible only to their owner using authentication and authorization checks. Integrity uses cryptographic SHA-256 hashes and tamper-evident audit logs to prove nobody secretly changed a grade or document. Availability protects systems from overload using rate limiting and clean error handling. Instead of relying on one lock, engineers layer these controls together — a strategy known as Defense in Depth.",
    "The very same SHA-256 hashing family that protects your file checksums in this LMS also secures software updates and blockchain ledgers worldwide!",
    ["Confidentiality stops unauthorized reading (RBAC + private media streams).", "Integrity detects secret tampering (SHA-256 checksums + hash-chained logs).", "Defense in Depth ensures one mistake never compromises the whole system."],
    15, 1
  );
  await addLesson(
    csM1, csId, "Passwords, Salted Hashing & 2FA Explained",
    "Never store a user's plain-text password in a database! Modern systems run every password through a slow, salted hashing algorithm like scrypt or Argon2id. A random salt guarantees two students with the same password still produce completely different hashes. Adding Two-Factor Authentication (TOTP 2FA) creates a rotating 6-digit code every 30 seconds based on a shared secret and the current clock — so even a stolen password cannot unlock your account.",
    "CurioVault uses constant-time comparison (timingSafeEqual) so attackers cannot even guess password hashes by measuring how many nanoseconds a check takes!",
    ["Salted scrypt hashing resists rainbow tables and brute-force GPUs.", "HttpOnly + SameSite cookies protect session tokens from XSS theft.", "TOTP 2FA implements RFC 6238 rotating codes every 30 seconds."],
    12, 2
  );

  // History module & lesson
  const hisM1 = await addModule(hisId, "Module 1: Networks of Curiosity", "How curiosity traveled across oceans and continents.", 1);
  await addLesson(
    hisM1, hisId, "The Silk Road of Ideas & Inventions",
    "History remembers the Silk Road for spices and textiles, yet its most lasting cargo was knowledge. Scholars, astronomers, and engineers exchanged paper-making techniques, algebraic notation, medical encyclopedias, and brass astrolabes along caravan routes connecting Asia, the Middle East, and Europe. Translation centers like Baghdad's House of Wisdom preserved Greek, Indian, and Persian science — proving that breakthroughs accelerate when diverse thinkers share open questions.",
    "The word 'algorithm' comes from the name of 9th-century mathematician Muhammad ibn Musa al-Khwarizmi, who worked at the House of Wisdom!",
    ["Trade networks double as scientific communication networks.", "Papermaking dramatically lowered the cost of sharing textbooks.", "Algebra and algorithms emerged from cross-cultural collaboration."],
    11, 1
  );

  // Mark initial completed lessons for realistic student progress
  await query("INSERT INTO lesson_progress (lesson_id, user_id) VALUES ($1,$2)", [bioL1, ananyaId]);
  await query("INSERT INTO lesson_progress (lesson_id, user_id) VALUES ($1,$2)", [phyL1, ananyaId]);
  await query("INSERT INTO lesson_progress (lesson_id, user_id) VALUES ($1,$2)", [csL1, kabirId]);

  // Seed safe documents (and save copies in UPLOAD_DIR so integrity check verifies real bytes!)
  const saveSeedDoc = async ({ title, filename, content, courseId, ownerId, visibility }) => {
    const safeStorage = `seed-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.txt`;
    const buf = Buffer.from(content, "utf8");
    await fs.writeFile(path.join(UPLOAD_DIR, safeStorage), buf);
    const hash = sha256Hex(buf);
    await query(
      `INSERT INTO documents (title, original_filename, storage_path, mime_type, file_size, sha256_hash, content, course_id, owner_id, visibility, scan_status, scan_notes)
       VALUES ($1,$2,$3,'text/plain',$4,$5,$6,$7,$8,$9,'clean','Verified by CurioVault upload guard')`,
      [title, filename, safeStorage, buf.length, hash, content, courseId, ownerId, visibility]
    );
    const res = await query("SELECT id FROM documents WHERE storage_path = $1", [safeStorage]);
    return res.rows[0].id;
  };

  const photoDocId = await saveSeedDoc({
    title: "Photosynthesis — Core Study Guide",
    filename: "sample-lesson.txt",
    content: "Photosynthesis is the process by which green plants make their own food. It takes place mainly in the leaves inside chloroplasts. Plants use sunlight, water and carbon dioxide to create energy. Chlorophyll in the leaves absorbs the light energy, especially red and blue wavelengths. Glucose is produced as food for the plant and fuels growth and repair. Oxygen is released into the air through microscopic pores called stomata. Without photosynthesis, life as we know it would run out of both food energy and breathable oxygen.",
    courseId: bioId,
    ownerId: mayaId,
    visibility: "course",
  });

  await saveSeedDoc({
    title: "Light Refraction & Rainbow Optics",
    filename: "optics-refraction.txt",
    content: "Light travels fastest in a vacuum at nearly 300,000 kilometers per second. When sunlight enters water, glass, or a diamond, its speed decreases and its path bends sharply. Scientists call this bending effect refraction. A triangular glass prism reveals that white light is actually a blend of many wavelengths, from long red waves to shorter violet waves. Each wavelength slows down by a slightly different amount, spreading white light into a vivid spectrum. Raindrops act like millions of tiny prisms after rainfall, curving sunlight into glowing rainbows.",
    courseId: phyId,
    ownerId: rohanId,
    visibility: "course",
  });

  const secDocId = await saveSeedDoc({
    title: "Web Security Blueprint: CIA Triad & OWASP Basics",
    filename: "cyber-defense-notes.txt",
    content: "Building a secure Learning Management System requires protecting every portal: Student, Teacher, and Admin. Confidentiality ensures that one student cannot view another student's private documents or media files by guessing a URL or changing an ID. Integrity guarantees that uploaded notes, grades, and audit logs cannot be silently altered, verified through SHA-256 checksums and hash-chained logs. Authentication must use strong salted scrypt password hashing, HttpOnly session cookies, CSRF tokens, and optional TOTP two-factor authentication. Rate limiting and automatic account lockouts slow down brute-force attackers. Input validation, parameterized SQL queries, and strict Content Security Policy headers prevent SQL injection and cross-site scripting.",
    courseId: csId,
    ownerId: rohanId,
    visibility: "course",
  });

  await saveSeedDoc({
    title: "Silk Road & The House of Wisdom",
    filename: "silk-road-science.txt",
    content: "Across centuries, the Silk Road carried far more than silk and spices. Scholars traveling between India, Central Asia, Baghdad, and Europe traded paper-making methods, decimal numbers, astronomy tables, and medical texts. In the House of Wisdom, thinkers translated ancient works and added bold new discoveries in optics and algebra. That spirit of open curiosity shows how scientific progress accelerates whenever people share evidence carefully across cultures.",
    courseId: hisId,
    ownerId: mayaId,
    visibility: "course",
  });

  // Private document belonging ONLY to Ananya (demonstrates real IDOR/BOLA isolation!)
  await saveSeedDoc({
    title: "My Personal Biology Exam Prep Notes",
    filename: "ananya-private-prep.txt",
    content: "Remember to revise the difference between light-dependent reactions in the thylakoids and the Calvin Cycle in the stroma. Stomata open to let carbon dioxide enter and oxygen exit. Chlorophyll absorbs blue and red light strongly and reflects green light. Question to ask Prof. Patel tomorrow: why do autumn leaves turn orange and gold?",
    courseId: bioId,
    ownerId: ananyaId,
    visibility: "private",
  });

  // Assignments & one sample submission
  const dueNextWeek = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
  const dueInTwoWeeks = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);

  await query(
    `INSERT INTO assignments (course_id, title, instructions, due_date, max_points, created_by)
     VALUES ($1,$2,$3,$4,$5,$6)`,
    [bioId, "Design a Leaf Solar-Factory Diagram", "Explain in 4–6 sentences how sunlight, water, and carbon dioxide move inside a leaf to make glucose and oxygen. Bonus: describe one everyday analogy you heard in the NotebookLM Audio Overview!", dueNextWeek, 100, mayaId]
  );
  const a1Res = await query("SELECT id FROM assignments WHERE title LIKE 'Design a Leaf%' LIMIT 1");
  const a1Id = a1Res.rows[0].id;

  await query(
    `INSERT INTO assignments (course_id, title, instructions, due_date, max_points, created_by)
     VALUES ($1,$2,$3,$4,$5,$6)`,
    [csId, "Spot the Vulnerability: LMS Security Audit", "Review the starter LMS flaws (x-user header spoofing, static /media exposure, unescaped SVG). Pick two flaws and explain how CurioVault fixes each one using Defense in Depth.", dueInTwoWeeks, 100, rohanId]
  );

  await query(
    `INSERT INTO submissions (assignment_id, student_id, response_text, status)
     VALUES ($1,$2,$3,'submitted')`,
    [a1Id, ananyaId, "A leaf works like a sunlit kitchen! Stomata open like tiny windows letting CO2 drift in, roots deliver water through xylem pipes, and chlorophyll acts as solar panels inside chloroplasts to cook glucose for energy while releasing fresh oxygen."]
  );

  // Quizzes with explanations
  const createQuiz = async (courseId, docId, title, desc, passScore, xpReward, createdBy, questions) => {
    await query(
      `INSERT INTO quizzes (course_id, document_id, title, description, pass_score, xp_reward, time_limit_min, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,10,$7)`,
      [courseId, docId, title, desc, passScore, xpReward, createdBy]
    );
    const qRes = await query("SELECT id FROM quizzes WHERE title = $1 LIMIT 1", [title]);
    const quizId = qRes.rows[0].id;
    for (let i = 0; i < questions.length; i++) {
      const q = questions[i];
      await query(
        `INSERT INTO quiz_questions (quiz_id, prompt, options_json, correct_index, explanation, position)
         VALUES ($1,$2,$3,$4,$5,$6)`,
        [quizId, q.prompt, JSON.stringify(q.options), q.correctIndex, q.explanation, i + 1]
      );
    }
    return quizId;
  };

  const bioQuizId = await createQuiz(
    bioId, photoDocId,
    "Photosynthesis Power-Up Quiz",
    "Test your mastery of chlorophyll, stomata, glucose, and oxygen release.",
    60, 60, mayaId,
    [
      {
        prompt: "Which pigment inside chloroplasts absorbs sunlight for photosynthesis?",
        options: ["Hemoglobin", "Chlorophyll", "Melanin", "Insulin"],
        correctIndex: 1,
        explanation: "Chlorophyll absorbs blue and red light energy and reflects green light — giving leaves their green color.",
      },
      {
        prompt: "Which tiny pores on a leaf allow carbon dioxide in and oxygen out?",
        options: ["Xylem", "Roots", "Stomata", "Stems"],
        correctIndex: 2,
        explanation: "Stomata are controlled by guard cells to balance gas exchange and water conservation.",
      },
      {
        prompt: "What are the two main products of photosynthesis?",
        options: ["Water and carbon dioxide", "Glucose and oxygen", "Nitrogen and starch", "Salt and heat"],
        correctIndex: 1,
        explanation: "Plants build glucose for chemical energy and release oxygen gas into the atmosphere.",
      },
      {
        prompt: "Why do leaves generally appear green to our eyes?",
        options: ["They absorb only green light", "They reflect green wavelengths", "They glow green at night", "Water inside them is green"],
        correctIndex: 1,
        explanation: "Because chlorophyll absorbs red/blue wavelengths strongly and reflects green light back to our eyes.",
      },
    ]
  );

  await createQuiz(
    csId, secDocId,
    "Cyber Security Guardian Challenge",
    "Prove you know how RBAC, salted scrypt hashing, CSRF, and 2FA protect portals!",
    67, 80, rohanId,
    [
      {
        prompt: "Why is trusting an `x-user` request header from the browser a critical vulnerability?",
        options: ["It makes pages load slowly", "Any user can forge it to impersonate a teacher or admin", "Headers cannot carry strings", "It uses too much disk space"],
        correctIndex: 1,
        explanation: "Client headers are completely attacker-controlled; real auth requires server-verified signed or opaque HttpOnly sessions.",
      },
      {
        prompt: "Which security flaw happens when Student 2 accesses Student 1's private file by changing `/media/5.mp3`?",
        options: ["Broken Access Control (IDOR/BOLA)", "CSS Overflow", "DNS Caching", "Font Fallback"],
        correctIndex: 0,
        explanation: "Private files must always be served through an authenticated, ownership-checking endpoint — never raw static folders.",
      },
      {
        prompt: "What does a cryptographic SHA-256 hash chain protect in CurioVault's audit logs?",
        options: ["Video frame rate", "Log tamper-evidence & integrity", "Screen brightness", "Course thumbnails"],
        correctIndex: 1,
        explanation: "Each log entry hashes the previous entry's hash, so modifying even one past record breaks the chain immediately.",
      },
      {
        prompt: "Why do we add a unique random salt before hashing every password with scrypt?",
        options: ["To shorten passwords", "To ensure identical passwords produce completely different hashes", "To store passwords in plain text", "To disable HTTPS"],
        correctIndex: 1,
        explanation: "Unique salts defeat precomputed rainbow tables and prevent attackers from spotting duplicate passwords.",
      },
    ]
  );

  // Sample quiz attempt for Ananya
  await query(
    `INSERT INTO quiz_attempts (quiz_id, student_id, answers_json, score_pct, correct_count, total_count, passed, xp_earned)
     VALUES ($1,$2,$3,100,4,4,1,60)`,
    [bioQuizId, ananyaId, JSON.stringify([1, 2, 1, 1])]
  );

  // Announcements
  await query(
    `INSERT INTO announcements (course_id, author_id, title, body, priority) VALUES ($1,$2,$3,$4,$5)`,
    [null, adminId, "Welcome to CurioVault LMS — Security First!", "Every portal (Student, Teacher, Admin) now runs on salted scrypt passwords, HttpOnly sessions, CSRF protection, private media streaming, SHA-256 file verification, and optional TOTP 2FA. Visit Account & Security to try enabling 2FA!", "important"]
  );
  await query(
    `INSERT INTO announcements (course_id, author_id, title, body, priority) VALUES ($1,$2,$3,$4,$5)`,
    [bioId, mayaId, "Try the New NotebookLM Audio Podcast!", "Open 'Photosynthesis — Core Study Guide' in NotebookLM Studio to hear Maya and Arjun break down light-dependent reactions, generate an HD explainer video, and test yourself with flashcards!", "normal"]
  );
  await query(
    `INSERT INTO announcements (course_id, author_id, title, body, priority) VALUES ($1,$2,$3,$4,$5)`,
    [csId, rohanId, "Security Audit Assignment Live", "Your Cyber Defense audit assignment is due in two weeks. Check out Module 1 and try asking the NotebookLM Q&A tutor why static /media folders are dangerous.", "normal"]
  );

  // Discussion posts
  await query(
    `INSERT INTO discussions (course_id, user_id, title, body, upvotes, is_pinned) VALUES ($1,$2,$3,$4,5,1)`,
    [bioId, ananyaId, "Why do leaves turn orange and red in autumn?", "If chlorophyll reflects green light, are the orange pigments already hiding inside the leaf all summer?"]
  );
  const d1Res = await query("SELECT id FROM discussions WHERE title LIKE 'Why do leaves%' LIMIT 1");
  await query(
    `INSERT INTO discussions (course_id, user_id, parent_id, body, upvotes) VALUES ($1,$2,$3,$4,3)`,
    [bioId, mayaId, d1Res.rows[0].id, "Spot-on curiosity, Ananya! Carotenoids (yellow and orange pigments) are indeed there all year. When days shorten, the tree breaks down chlorophyll first, revealing the warm colors underneath!"]
  );
  await query(
    `INSERT INTO discussions (course_id, user_id, title, body, upvotes, is_pinned) VALUES ($1,$2,$3,$4,4,0)`,
    [csId, kabirId, "Cool discovery: hash-chaining audit logs!", "Just tested the concept in class — changing a single character in log #2 breaks every single hash after it. Way cooler than a plain text file!"]
  );

  // Badges for students
  await query(
    `INSERT INTO badges (user_id, badge_code, badge_name, badge_desc) VALUES ($1,$2,$3,$4)`,
    [ananyaId, "first_lesson", "Curious Spark", "Completed your very first interactive lesson."]
  );
  await query(
    `INSERT INTO badges (user_id, badge_code, badge_name, badge_desc) VALUES ($1,$2,$3,$4)`,
    [ananyaId, "quiz_ace", "Quiz Ace", "Scored 100% on a course mastery quiz!"]
  );
  await query(
    `INSERT INTO badges (user_id, badge_code, badge_name, badge_desc) VALUES ($1,$2,$3,$4)`,
    [kabirId, "security_scout", "Security Scout", "Started the Code, Algorithms & Cyber Defense track."]
  );

  // Seed initial tamper-evident audit chain entries
  await logAudit(null, {
    actor: { id: adminId, email: "admin@curiovault.edu", role: "admin" },
    action: "SYSTEM_BOOTSTRAP",
    resourceType: "system",
    resourceId: "curiovault-v2",
    severity: "info",
    details: { message: "Initialized hardened schema, RBAC policies, and hash-chained audit ledger" },
  });
  await logAudit(null, {
    actor: { id: mayaId, email: "maya.patel@curiovault.edu", role: "teacher" },
    action: "DOC_UPLOADED",
    resourceType: "document",
    resourceId: String(photoDocId),
    severity: "info",
    details: { title: "Photosynthesis — Core Study Guide", scanStatus: "clean" },
  });
  await logAudit(null, {
    actor: { id: rohanId, email: "rohan.verma@curiovault.edu", role: "teacher" },
    action: "SECURITY_POLICY_VERIFIED",
    resourceType: "policy",
    resourceId: "defaults",
    severity: "info",
    details: { lockoutThreshold: 5, protectedMedia: true, csrfEnabled: true },
  });

  console.log("[SEED] CurioVault LMS ready with 4 courses, 5 accounts, quizzes, assignments & private file isolation.");
}
