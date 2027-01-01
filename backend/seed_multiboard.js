// Idempotent Multi-Board LMS Seeder.
// Preserves all existing CurioVault users/courses/documents and adds:
//   - All 8 required role accounts (with real scrypt hashes)
//   - Multi-tenant school structure (plus a 2nd tenant for isolation testing)
//   - 4 Educational Boards (TN_STATE, CBSE, ICSE [9-10], ISC [11-12])
//   - CLEARLY LABELLED "DEMO — NOT OFFICIAL CURRICULUM" entries (never claiming official syllabus!)
//   - Enhanced 12-type assessments wired to strict >70% chapter unlocks
//   - Sample attendance, timetable, calendar, notifications, subscription plans
import { query } from "./db.js";
import { hashPassword } from "./security.js";

async function ensureUser({ email, fullName, password, role, gradeLevel, color, boardCode = "", academicYear = "2026-27", classLevel = null, streamName = "", sectionName = "A", tenantId = 1, schoolId = 1 }) {
  const existing = await query("SELECT id FROM users WHERE email = $1", [email]);
  if (existing.rows[0]) {
    // Backfill tenant/curriculum context only if empty
    await query(
      `UPDATE users SET tenant_id = COALESCE(NULLIF(tenant_id, 0), $1), school_id = COALESCE(NULLIF(school_id, 0), $2),
       board_code = CASE WHEN board_code IS NULL OR board_code = '' THEN $3 ELSE board_code END,
       academic_year = CASE WHEN academic_year IS NULL OR academic_year = '' THEN $4 ELSE academic_year END,
       class_level = COALESCE(class_level, $5),
       stream_name = CASE WHEN stream_name IS NULL OR stream_name = '' THEN $6 ELSE stream_name END,
       section_name = CASE WHEN section_name IS NULL OR section_name = '' THEN $7 ELSE section_name END
       WHERE id = $8`,
      [tenantId, schoolId, boardCode, academicYear, classLevel, streamName, sectionName, existing.rows[0].id]
    );
    return existing.rows[0].id;
  }
  const passwordHash = await hashPassword(password);
  await query(
    `INSERT INTO users (email, full_name, password_hash, role, grade_level, avatar_color, tenant_id, school_id, board_code, academic_year, class_level, stream_name, section_name, last_active_date)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
    [
      email, fullName, passwordHash, role, gradeLevel, color,
      tenantId, schoolId, boardCode, academicYear, classLevel, streamName, sectionName,
      new Date().toISOString().slice(0, 10),
    ]
  );
  const res = await query("SELECT id FROM users WHERE email = $1", [email]);
  return res.rows[0].id;
}

export async function seedMultiBoardData() {
  // 1. Tenants & Schools
  let t1 = (await query("SELECT id FROM tenants WHERE slug = 'curiovault-demo'")).rows[0]?.id;
  if (!t1) {
    await query(
      `INSERT INTO tenants (slug, name, plan_code, status, seat_limit, storage_limit_mb, ai_credits_monthly)
       VALUES ('curiovault-demo', 'CurioVault Model School', 'school_standard', 'active', 500, 10240, 2000)`
    );
    t1 = (await query("SELECT id FROM tenants WHERE slug = 'curiovault-demo'")).rows[0].id;
  }
  let t2 = (await query("SELECT id FROM tenants WHERE slug = 'horizon-academy'")).rows[0]?.id;
  if (!t2) {
    await query(
      `INSERT INTO tenants (slug, name, plan_code, status, seat_limit, storage_limit_mb, ai_credits_monthly)
       VALUES ('horizon-academy', 'Horizon Academy (Tenant B)', 'school_standard', 'active', 250, 5120, 1000)`
    );
    t2 = (await query("SELECT id FROM tenants WHERE slug = 'horizon-academy'")).rows[0].id;
  }

  let s1 = (await query("SELECT id FROM schools WHERE code = 'CVMS-001'")).rows[0]?.id;
  if (!s1) {
    await query(
      `INSERT INTO schools (tenant_id, name, code, board_codes_json, city, state, contact_email)
       VALUES ($1, 'CurioVault Model Senior Secondary School', 'CVMS-001', '["TN_STATE","CBSE","ICSE","ISC"]', 'Chennai', 'Tamil Nadu', 'office@curiovault.edu')`,
      [t1]
    );
    s1 = (await query("SELECT id FROM schools WHERE code = 'CVMS-001'")).rows[0].id;
  }
  let s2 = (await query("SELECT id FROM schools WHERE code = 'HA-002'")).rows[0]?.id;
  if (!s2) {
    await query(
      `INSERT INTO schools (tenant_id, name, code, board_codes_json, city, state, contact_email)
       VALUES ($1, 'Horizon Academy', 'HA-002', '["CBSE"]', 'Coimbatore', 'Tamil Nadu', 'admin@horizonacademy.edu')`,
      [t2]
    );
    s2 = (await query("SELECT id FROM schools WHERE code = 'HA-002'")).rows[0].id;
  }

  const c1 = await query("SELECT id FROM campuses WHERE school_id = $1 LIMIT 1", [s1]);
  if (!c1.rows[0]) {
    await query(
      `INSERT INTO campuses (tenant_id, school_id, name, address)
       VALUES ($1, $2, 'Main Campus — Anna Nagar', 'Chennai, Tamil Nadu (Demo Address)')`,
      [t1, s1]
    );
  }

  // 2. Academic Years
  for (const [code, label, start, end, current] of [
    ["2025-26", "Academic Year 2025–2026", "2025-06-01", "2026-04-30", 0],
    ["2026-27", "Academic Year 2026–2027", "2026-06-01", "2027-04-30", 1],
  ]) {
    const exists = await query("SELECT id FROM academic_years WHERE code = $1", [code]);
    if (!exists.rows[0]) {
      await query(
        "INSERT INTO academic_years (code, label, start_date, end_date, is_current) VALUES ($1,$2,$3,$4,$5)",
        [code, label, start, end, current]
      );
    }
  }

  // 3. Boards (ICSE = Classes 9-10 ONLY; ISC = Classes 11-12 ONLY; distinct!)
  const boards = [
    ["TN_STATE", "Tamil Nadu State Board (Samacheer Kalvi)", "TN State", "[9,10,11,12]", "https://tnschools.gov.in", "State Board curriculum shared uniformly across Tamil Nadu for Classes 9–12."],
    ["CBSE", "Central Board of Secondary Education", "CBSE", "[9,10,11,12]", "https://cbseacademic.nic.in", "National CBSE curriculum for Classes 9–12."],
    ["ICSE", "Indian Certificate of Secondary Education (CISCE)", "ICSE", "[9,10]", "https://cisce.org", "Secondary curriculum for Classes 9–10. Distinct from ISC."],
    ["ISC", "Indian School Certificate (CISCE)", "ISC", "[11,12]", "https://cisce.org", "Higher secondary curriculum for Classes 11–12. Distinct from ICSE."],
  ];
  for (const [code, name, shortName, classes, url, desc] of boards) {
    const exists = await query("SELECT id FROM boards WHERE code = $1", [code]);
    if (!exists.rows[0]) {
      await query(
        `INSERT INTO boards (code, name, short_name, supported_classes_json, official_website, description, is_active)
         VALUES ($1,$2,$3,$4,$5,$6,1)`,
        [code, name, shortName, classes, url, desc]
      );
    }
  }

  // 4. All 8 Required Role Accounts (preserving existing accounts!)
  const ananyaId = await ensureUser({
    email: "ananya.s@curiovault.edu", fullName: "Ananya Sharma", password: "LearnBio#2026",
    role: "student", gradeLevel: "Class 10", color: "#ea580c",
    boardCode: "TN_STATE", academicYear: "2026-27", classLevel: 10, sectionName: "A", tenantId: t1, schoolId: s1,
  });
  const kabirId = await ensureUser({
    email: "kabir.m@curiovault.edu", fullName: "Kabir Mehta", password: "LearnCode#2026",
    role: "student", gradeLevel: "Class 11", color: "#0284c7",
    boardCode: "CBSE", academicYear: "2026-27", classLevel: 11, streamName: "Science (PCM+CS)", sectionName: "A", tenantId: t1, schoolId: s1,
  });
  const mayaId = await ensureUser({
    email: "maya.patel@curiovault.edu", fullName: "Prof. Maya Patel", password: "TeachSci#2026",
    role: "teacher", gradeLevel: "Faculty", color: "#0d9488", tenantId: t1, schoolId: s1,
  });
  const rohanId = await ensureUser({
    email: "rohan.verma@curiovault.edu", fullName: "Prof. Rohan Verma", password: "TeachTech#2026",
    role: "teacher", gradeLevel: "Faculty", color: "#1d4ed8", tenantId: t1, schoolId: s1,
  });
  const parentId = await ensureUser({
    email: "parent.sharma@curiovault.edu", fullName: "Priya Sharma", password: "ParentSafe#2026",
    role: "parent", gradeLevel: "Parent", color: "#7c3aed", tenantId: t1, schoolId: s1,
  });
  const coordId = await ensureUser({
    email: "coordinator@curiovault.edu", fullName: "Dr. Karthik Subramanian", password: "CoordAcad#2026",
    role: "coordinator", gradeLevel: "Coordinator", color: "#0891b2", tenantId: t1, schoolId: s1,
  });
  const schoolAdminId = await ensureUser({
    email: "school.admin@curiovault.edu", fullName: "Lakshmi Narayanan", password: "SchoolAdm#2026",
    role: "school_admin", gradeLevel: "School Admin", color: "#4338ca", tenantId: t1, schoolId: s1,
  });
  const contentAdminId = await ensureUser({
    email: "content.admin@curiovault.edu", fullName: "Suresh Babu", password: "ContentAdm#2026",
    role: "content_admin", gradeLevel: "Content Admin", color: "#be123c", tenantId: t1, schoolId: s1,
  });
  await ensureUser({
    email: "super.admin@curiovault.edu", fullName: "Arvind Krishnan", password: "SuperVault#2026",
    role: "super_admin", gradeLevel: "Super Admin", color: "#0f172a", tenantId: t1, schoolId: s1,
  });
  await ensureUser({
    email: "support@curiovault.edu", fullName: "Divya Ramesh", password: "SupportHelp#2026",
    role: "support_agent", gradeLevel: "Support", color: "#059669", tenantId: t1, schoolId: s1,
  });
  // Tenant B isolated user for cross-tenant security verification
  await ensureUser({
    email: "student.b@horizonacademy.edu", fullName: "Rohan TenantB", password: "OtherSch#2026",
    role: "student", gradeLevel: "Class 10", color: "#64748b",
    boardCode: "CBSE", academicYear: "2026-27", classLevel: 10, sectionName: "B", tenantId: t2, schoolId: s2,
  });

  // Consent-authorized guardian link: Priya Sharma -> Ananya Sharma ONLY
  const glExists = await query("SELECT id FROM guardian_links WHERE parent_id = $1 AND student_id = $2", [parentId, ananyaId]);
  if (!glExists.rows[0]) {
    await query(
      `INSERT INTO guardian_links (tenant_id, parent_id, student_id, relationship, consent_verified, created_by)
       VALUES ($1,$2,$3,'Mother',1,$4)`,
      [t1, parentId, ananyaId, schoolAdminId]
    );
  }

  // School Classes & Teacher Allocations
  const ensureSchoolClass = async (boardCode, classLevel, streamName, sectionName, teacherId, room) => {
    const ex = await query(
      `SELECT id FROM school_classes WHERE school_id=$1 AND academic_year='2026-27' AND board_code=$2 AND class_level=$3 AND stream_name=$4 AND section_name=$5`,
      [s1, boardCode, classLevel, streamName, sectionName]
    );
    if (ex.rows[0]) return ex.rows[0].id;
    await query(
      `INSERT INTO school_classes (tenant_id, school_id, academic_year, board_code, class_level, stream_name, section_name, class_teacher_id, room_label)
       VALUES ($1,$2,'2026-27',$3,$4,$5,$6,$7,$8)`,
      [t1, s1, boardCode, classLevel, streamName, sectionName, teacherId, room]
    );
    return (await query(
      `SELECT id FROM school_classes WHERE school_id=$1 AND academic_year='2026-27' AND board_code=$2 AND class_level=$3 AND stream_name=$4 AND section_name=$5`,
      [s1, boardCode, classLevel, streamName, sectionName]
    )).rows[0].id;
  };
  const clsTn10A = await ensureSchoolClass("TN_STATE", 10, "", "A", mayaId, "Room 204");
  const clsCbse11A = await ensureSchoolClass("CBSE", 11, "Science (PCM+CS)", "A", rohanId, "Lab 301");

  const taEx = await query("SELECT COUNT(*) AS cnt FROM teacher_allocations");
  if (Number(taEx.rows[0]?.cnt || 0) === 0) {
    await query(
      `INSERT INTO teacher_allocations (tenant_id, school_id, teacher_id, school_class_id, board_code, academic_year, class_level, section_name, subject_name)
       VALUES ($1,$2,$3,$4,'TN_STATE','2026-27',10,'A','Science (Demo)')`,
      [t1, s1, mayaId, clsTn10A]
    );
    await query(
      `INSERT INTO teacher_allocations (tenant_id, school_id, teacher_id, school_class_id, board_code, academic_year, class_level, section_name, subject_name)
       VALUES ($1,$2,$3,$4,'CBSE','2026-27',11,'A','Physics (Demo)')`,
      [t1, s1, rohanId, clsCbse11A]
    );
    await query(
      `INSERT INTO teacher_allocations (tenant_id, school_id, teacher_id, school_class_id, board_code, academic_year, class_level, section_name, subject_name)
       VALUES ($1,$2,$3,$4,'CBSE','2026-27',11,'A','Computer Science (Demo)')`,
      [t1, s1, rohanId, clsCbse11A]
    );
  }

  // 5. DEMO Curriculum — STRICTLY LABELLED "DEMO — NOT OFFICIAL CURRICULUM"
  // We intentionally leave some board/year/class combinations unconfigured so the
  // required "Curriculum not configured. Please contact the authorized curriculum administrator." state works!
  const currCount = await query("SELECT COUNT(*) AS cnt FROM curriculum_versions");
  if (Number(currCount.rows[0]?.cnt || 0) === 0) {
    const createDemoVersion = async (boardCode, academicYear, classLevel, streamName, label) => {
      await query(
        `INSERT INTO curriculum_versions
         (board_code, academic_year, class_level, stream_name, version_number, label, official_source_name, source_reference_url, import_date, verification_status, approval_status, is_demo, notes, created_by, approved_by, published_at)
         VALUES ($1,$2,$3,$4,1,$5,'DEMO — NOT OFFICIAL CURRICULUM','', $6,'demo','published',1,'Development demonstration entries only. Replace with verified official syllabus import before production use.',$7,$7,$8)`,
        [boardCode, academicYear, classLevel, streamName, label, new Date().toISOString().slice(0, 10), contentAdminId, new Date().toISOString()]
      );
      return (await query(
        "SELECT id FROM curriculum_versions WHERE board_code=$1 AND academic_year=$2 AND class_level=$3 AND stream_name=$4 ORDER BY id DESC LIMIT 1",
        [boardCode, academicYear, classLevel, streamName]
      )).rows[0].id;
    };

    const addSubjectTree = async (verId, boardCode, year, classLevel, streamName, subjCode, subjName, units) => {
      await query(
        `INSERT INTO curriculum_subjects (curriculum_version_id, board_code, academic_year, class_level, stream_name, subject_code, subject_name, language_medium, is_compulsory, is_demo)
         VALUES ($1,$2,$3,$4,$5,$6,$7,'English',1,1)`,
        [verId, boardCode, year, classLevel, streamName, subjCode, subjName]
      );
      const subjectId = (await query(
        "SELECT id FROM curriculum_subjects WHERE curriculum_version_id=$1 AND subject_code=$2 ORDER BY id DESC LIMIT 1",
        [verId, subjCode]
      )).rows[0].id;

      let prevChapterId = null;
      let chapterIds = [];
      let topicIds = [];
      for (const u of units) {
        await query(
          "INSERT INTO curriculum_units (subject_id, unit_number, unit_title, description) VALUES ($1,$2,$3,$4)",
          [subjectId, u.number, u.title, u.desc || ""]
        );
        const unitId = (await query("SELECT id FROM curriculum_units WHERE subject_id=$1 AND unit_number=$2 ORDER BY id DESC LIMIT 1", [subjectId, u.number])).rows[0].id;
        for (const ch of u.chapters) {
          await query(
            `INSERT INTO curriculum_chapters (unit_id, subject_id, chapter_number, chapter_title, description, prerequisite_chapter_id, unlock_threshold, is_demo)
             VALUES ($1,$2,$3,$4,$5,$6,70.0,1)`,
            [unitId, subjectId, ch.number, ch.title, ch.desc || "", prevChapterId]
          );
          const chId = (await query("SELECT id FROM curriculum_chapters WHERE subject_id=$1 AND chapter_number=$2 ORDER BY id DESC LIMIT 1", [subjectId, ch.number])).rows[0].id;
          chapterIds.push(chId);
          prevChapterId = chId;
          for (const tp of ch.topics) {
            await query(
              `INSERT INTO curriculum_topics (chapter_id, topic_number, topic_title, summary, key_concepts_json, worked_examples_json, estimated_minutes, is_demo)
               VALUES ($1,$2,$3,$4,$5,$6,$7,1)`,
              [chId, tp.number, tp.title, tp.summary, JSON.stringify(tp.concepts || []), JSON.stringify(tp.examples || []), tp.mins || 25]
            );
            const tpId = (await query("SELECT id FROM curriculum_topics WHERE chapter_id=$1 AND topic_number=$2 ORDER BY id DESC LIMIT 1", [chId, tp.number])).rows[0].id;
            topicIds.push(tpId);
            for (const lo of (tp.outcomes || [])) {
              await query(
                "INSERT INTO curriculum_learning_outcomes (topic_id, outcome_code, outcome_text) VALUES ($1,$2,$3)",
                [tpId, lo.code, lo.text]
              );
            }
          }
        }
      }
      return { subjectId, chapterIds, topicIds };
    };

    // TN State Board — Class 10 (2026-27) — DEMO
    const tn10Ver = await createDemoVersion("TN_STATE", "2026-27", 10, "", "TN State Class 10 (DEMO — NOT OFFICIAL CURRICULUM)");
    const tnSci = await addSubjectTree(tn10Ver, "TN_STATE", "2026-27", 10, "", "TN10-SCI-DEMO", "Science (DEMO)", [
      {
        number: 1, title: "Life Processes & Optics (DEMO Unit)", desc: "Illustrative development unit — not an official syllabus extract.",
        chapters: [
          {
            number: 1, title: "Plant Photosynthesis & Nutrition (DEMO)", desc: "Sample chapter demonstrating strict >70% unlock progression.",
            topics: [
              {
                number: 1, title: "Light-Dependent & Calvin Cycle Basics",
                summary: "Green plants absorb sunlight using chlorophyll inside chloroplasts, take in water via roots and CO2 via stomata, and produce glucose while releasing oxygen.",
                concepts: ["Chlorophyll", "Stomata", "Thylakoids", "ATP & NADPH", "Glucose Synthesis"],
                examples: ["6CO2 + 6H2O + sunlight -> C6H12O6 + 6O2", "Guard cells close stomata during hot midday conditions to conserve water."],
                outcomes: [{ code: "DEMO-LO-1", text: "Explain the inputs, outputs, and organelles involved in photosynthesis." }],
              },
            ],
          },
          {
            number: 2, title: "Refraction & Lenses (DEMO)", desc: "Locked until Chapter 1 assessment score is strictly greater than 70.00%.",
            topics: [
              {
                number: 1, title: "Snell's Law & Prism Dispersion",
                summary: "When light passes between media of different optical density it changes speed and bends (refraction). Shorter violet wavelengths bend more than longer red wavelengths.",
                concepts: ["Refractive Index", "Angle of Incidence", "Snell's Law", "Prism Dispersion"],
                examples: ["n1 sin(theta1) = n2 sin(theta2)", "Diamond has refractive index ~2.42 vs glass ~1.50."],
                outcomes: [{ code: "DEMO-LO-2", text: "Apply Snell's Law to compare refraction across transparent media." }],
              },
            ],
          },
        ],
      },
    ]);
    await addSubjectTree(tn10Ver, "TN_STATE", "2026-27", 10, "", "TN10-MAT-DEMO", "Mathematics (DEMO)", [
      {
        number: 1, title: "Algebra & Graphs (DEMO Unit)",
        chapters: [
          {
            number: 1, title: "Quadratic Equations (DEMO)",
            topics: [
              {
                number: 1, title: "Discriminant & Parabola Roots",
                summary: "A quadratic ax^2 + bx + c = 0 has roots determined by the discriminant D = b^2 - 4ac, corresponding to x-intercepts of its parabolic graph.",
                concepts: ["Quadratic Formula", "Discriminant", "Parabola Vertex", "Real vs Complex Roots"],
                examples: ["For x^2 - 5x + 6 = 0, D = 25 - 24 = 1 > 0, giving distinct roots x = 2 and x = 3."],
                outcomes: [{ code: "DEMO-LO-M1", text: "Determine the nature of quadratic roots using the discriminant." }],
              },
            ],
          },
        ],
      },
    ]);

    // CBSE — Class 11 (2026-27, Science PCM+CS) — DEMO (distinct from TN State!)
    const cbse11Ver = await createDemoVersion("CBSE", "2026-27", 11, "Science (PCM+CS)", "CBSE Class 11 PCM+CS (DEMO — NOT OFFICIAL CURRICULUM)");
    await addSubjectTree(cbse11Ver, "CBSE", "2026-27", 11, "Science (PCM+CS)", "CBSE11-PHY-DEMO", "Physics (DEMO)", [
      {
        number: 1, title: "Mechanics & Kinematics (DEMO Unit)",
        chapters: [
          {
            number: 1, title: "Force, Motion & Newton's Laws (DEMO)",
            topics: [
              {
                number: 1, title: "Free-Body Diagrams & F = ma",
                summary: "Force equals mass times acceleration (F = ma). Newton's three laws govern inertia, momentum change, and action-reaction pairs.",
                concepts: ["Inertia", "Momentum", "Net Force", "Action-Reaction"],
                examples: ["A 2 kg cart pushed with 10 N net force accelerates at 5 m/s^2."],
                outcomes: [{ code: "DEMO-CBSE-P1", text: "Draw free-body diagrams and compute acceleration from net force." }],
              },
            ],
          },
        ],
      },
    ]);
    await addSubjectTree(cbse11Ver, "CBSE", "2026-27", 11, "Science (PCM+CS)", "CBSE11-CS-DEMO", "Computer Science (DEMO)", [
      {
        number: 1, title: "Algorithms & Security (DEMO Unit)",
        chapters: [
          {
            number: 1, title: "Binary Search & Flowcharts (DEMO)",
            topics: [
              {
                number: 1, title: "Divide and Conquer Complexity",
                summary: "Binary search repeatedly halves a sorted array, achieving O(log n) lookup time compared to O(n) linear scan.",
                concepts: ["Sorted Input", "Midpoint Index", "O(log n)", "Flowchart Branches"],
                examples: ["Searching 1,024 sorted items takes at most 10 comparisons."],
                outcomes: [{ code: "DEMO-CBSE-CS1", text: "Trace binary search steps and express logic using a flowchart." }],
              },
            ],
          },
        ],
      },
    ]);

    // ICSE — Class 9 (2026-27) — DEMO (distinct from ISC!)
    const icse9Ver = await createDemoVersion("ICSE", "2026-27", 9, "", "ICSE Class 9 (DEMO — NOT OFFICIAL CURRICULUM)");
    await addSubjectTree(icse9Ver, "ICSE", "2026-27", 9, "", "ICSE9-CHM-DEMO", "Chemistry (DEMO)", [
      {
        number: 1, title: "Atomic Structure (DEMO Unit)",
        chapters: [
          {
            number: 1, title: "Electron Shells & Bonding (DEMO)",
            topics: [
              {
                number: 1, title: "Bohr Shells & Valency",
                summary: "Electrons occupy quantized shells (K, L, M) with maximum capacities 2n^2. Valence electrons govern ionic and covalent bonding.",
                concepts: ["Protons & Neutrons", "K/L/M Shells", "Octet Rule", "Ionic vs Covalent"],
                examples: ["Sodium (2,8,1) transfers 1 electron to Chlorine (2,8,7) to form NaCl."],
                outcomes: [{ code: "DEMO-ICSE-C1", text: "Predict valency and bond type from electronic configuration." }],
              },
            ],
          },
        ],
      },
    ]);

    // ISC — Class 12 (2026-27, Science) — DEMO (distinct from ICSE!)
    const isc12Ver = await createDemoVersion("ISC", "2026-27", 12, "Science", "ISC Class 12 Science (DEMO — NOT OFFICIAL CURRICULUM)");
    await addSubjectTree(isc12Ver, "ISC", "2026-27", 12, "Science", "ISC12-BIO-DEMO", "Biology (DEMO)", [
      {
        number: 1, title: "Genetics & Molecular Biology (DEMO Unit)",
        chapters: [
          {
            number: 1, title: "DNA Replication & Heredity (DEMO)",
            topics: [
              {
                number: 1, title: "Base Pairing & Cell Division",
                summary: "DNA uses complementary base pairing (A-T, G-C) inside its double helix to copy genetic information accurately during cell division.",
                concepts: ["Double Helix", "Base Pairing", "Semi-Conservative Replication", "Mitosis"],
                examples: ["A template strand ATCG produces complementary strand TAGC."],
                outcomes: [{ code: "DEMO-ISC-B1", text: "Explain semi-conservative DNA replication using complementary base pairs." }],
              },
            ],
          },
        ],
      },
    ]);

    // Seed Chapter Unlock states for Ananya (Chapter 1 unlocked, Chapter 2 LOCKED requiring >70.00%!)
    if (tnSci.chapterIds.length >= 2) {
      await query(
        `INSERT INTO chapter_unlocks (student_id, chapter_id, state, unlocked_at)
         VALUES ($1,$2,'UNLOCKED',$3)`,
        [ananyaId, tnSci.chapterIds[0], new Date().toISOString()]
      );
      await query(
        `INSERT INTO chapter_unlocks (student_id, chapter_id, prerequisite_chapter_id, state)
         VALUES ($1,$2,$3,'LOCKED')`,
        [ananyaId, tnSci.chapterIds[1], tnSci.chapterIds[0]]
      );

      // Seed an Enhanced Assessment demonstrating strict >70.00% unlock + diverse question types!
      await query(
        `INSERT INTO assessments (tenant_id, title, description, assessment_type, board_code, academic_year, class_level, subject_id, chapter_id, topic_id, unlocks_chapter_id, duration_minutes, attempt_limit, pass_threshold_strict, total_marks, status, created_by)
         VALUES ($1,'Chapter 1 Mastery Check — Unlock Chapter 2 (DEMO)','Score strictly GREATER than 70.00% (e.g., 70.01%+ unlocks; 70.00% stays locked) to automatically unlock Chapter 2: Refraction & Lenses.','topic_assessment','TN_STATE','2026-27',10,$2,$3,$4,$5,15,5,70.0,10,'published',$6)`,
        [t1, tnSci.subjectId, tnSci.chapterIds[0], tnSci.topicIds[0], tnSci.chapterIds[1], mayaId]
      );
      const assessId = (await query("SELECT id FROM assessments WHERE title LIKE 'Chapter 1 Mastery Check%' LIMIT 1")).rows[0].id;
      await query("UPDATE chapter_unlocks SET assessment_id = $1 WHERE student_id = $2 AND chapter_id = $3", [assessId, ananyaId, tnSci.chapterIds[1]]);

      const qs = [
        ["single_mcq", "Which pigment absorbs red and blue light inside chloroplasts?", JSON.stringify(["Hemoglobin", "Chlorophyll", "Carotene", "Melanin"]), JSON.stringify({ index: 1 }), "Chlorophyll captures blue/red wavelengths and reflects green.", 2],
        ["multiple_select", "Select ALL required inputs for photosynthesis.", JSON.stringify(["Sunlight", "Carbon Dioxide (CO2)", "Water (H2O)", "Sodium Chloride"]), JSON.stringify({ indices: [0, 1, 2] }), "Plants combine sunlight, CO2, and water to produce glucose and oxygen.", 2],
        ["true_false", "Stomata help leaves exchange carbon dioxide and oxygen with the air.", JSON.stringify(["True", "False"]), JSON.stringify({ value: true }), "Guard cells regulate stomata pores for gas exchange.", 1],
        ["fill_blank", "The chemical food molecule synthesized by green plants during photosynthesis is _______.", JSON.stringify([]), JSON.stringify({ accepted: ["glucose", "c6h12o6"] }), "Glucose (C6H12O6) stores solar energy chemically.", 1],
        ["numerical", "In the balanced equation 6CO2 + 6H2O -> C6H12O6 + _O2, how many molecules of O2 are released?", JSON.stringify([]), JSON.stringify({ value: 6, tolerance: 0 }), "6 molecules of oxygen gas are produced.", 1],
        ["assertion_reason", "Assertion (A): Leaves appear green. Reason (R): Chlorophyll reflects green light wavelengths.", JSON.stringify(["Both A and R are true and R explains A", "Both A and R are true but R does not explain A", "A is true, R is false", "A is false, R is true"]), JSON.stringify({ index: 0 }), "Green wavelengths are reflected rather than absorbed.", 2],
        ["short_answer", "In 1–2 sentences, explain what guard cells do during hot afternoons.", JSON.stringify([]), JSON.stringify({ rubric: "Mentions closing stomata to reduce water loss." }), "Guard cells close stomata under heat/water stress to prevent dehydration.", 1],
      ];
      for (let i = 0; i < qs.length; i++) {
        const [qtype, prompt, opts, key, exp, marks] = qs[i];
        await query(
          `INSERT INTO assessment_questions (assessment_id, question_type, prompt, options_json, answer_key_json, explanation, marks, position, board_code, class_level, subject_id, topic_id)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'TN_STATE',10,$9,$10)`,
          [assessId, qtype, prompt, opts, key, exp, marks, i + 1, tnSci.subjectId, tnSci.topicIds[0]]
        );
      }
    }
  }

  // 6. Timetable, Calendar, Live Class (NO fake meeting links!), Attendance
  const ttCount = await query("SELECT COUNT(*) AS cnt FROM timetable_entries");
  if (Number(ttCount.rows[0]?.cnt || 0) === 0) {
    const entries = [
      ["Monday", 1, "09:00", "09:45", "Science (DEMO)", mayaId, "Room 204"],
      ["Monday", 2, "09:45", "10:30", "Mathematics (DEMO)", rohanId, "Room 204"],
      ["Tuesday", 1, "09:00", "09:45", "Mathematics (DEMO)", rohanId, "Room 204"],
      ["Tuesday", 2, "09:45", "10:30", "Science (DEMO)", mayaId, "Lab 102"],
      ["Wednesday", 1, "09:00", "09:45", "Science (DEMO)", mayaId, "Room 204"],
      ["Thursday", 1, "09:00", "09:45", "Mathematics (DEMO)", rohanId, "Room 204"],
      ["Friday", 1, "09:00", "09:45", "Revision & AI Tutor Lab", mayaId, "Studio 1"],
    ];
    for (const [day, p, start, end, subj, tid, room] of entries) {
      await query(
        `INSERT INTO timetable_entries (tenant_id, school_id, academic_year, board_code, class_level, section_name, day_of_week, period_number, start_time, end_time, subject_name, teacher_id, room)
         VALUES ($1,$2,'2026-27','TN_STATE',10,'A',$3,$4,$5,$6,$7,$8,$9)`,
        [t1, s1, day, p, start, end, subj, tid, room]
      );
    }
  }

  const calCount = await query("SELECT COUNT(*) AS cnt FROM academic_calendar_events");
  if (Number(calCount.rows[0]?.cnt || 0) === 0) {
    await query(
      `INSERT INTO academic_calendar_events (tenant_id, school_id, academic_year, title, event_type, start_date, end_date, description, created_by)
       VALUES ($1,$2,'2026-27','Mid-Term Revision Window','exam','2027-01-18','2027-01-25','Sample exam schedule — DEMO','${schoolAdminId}')`,
      [t1, s1]
    );
    await query(
      `INSERT INTO academic_calendar_events (tenant_id, school_id, academic_year, title, event_type, start_date, end_date, description, created_by)
       VALUES ($1,$2,'2026-27','Pongal / Harvest Festival Holiday','holiday','2027-01-14','2027-01-16','Scheduled school holiday — DEMO','${schoolAdminId}')`,
      [t1, s1]
    );
  }

  const lcCount = await query("SELECT COUNT(*) AS cnt FROM live_classes");
  if (Number(lcCount.rows[0]?.cnt || 0) === 0) {
    await query(
      `INSERT INTO live_classes (tenant_id, school_id, title, description, board_code, academic_year, class_level, section_name, subject_name, teacher_id, meeting_provider, meeting_url, scheduled_start, duration_minutes, join_policy, status)
       VALUES ($1,$2,'Doubt-Clearing Session: Photosynthesis & Optics (DEMO)','Teacher-led Q&A. Connect Google Meet credentials or paste an authorized meeting URL to enable joining.','TN_STATE','2026-27',10,'A','Science (DEMO)',$3,'unconfigured','','2027-01-05T10:30:00Z',45,'enrolled_only','scheduled')`,
      [t1, s1, mayaId]
    );
  }

  const attCount = await query("SELECT COUNT(*) AS cnt FROM attendance_records");
  if (Number(attCount.rows[0]?.cnt || 0) === 0) {
    const daysBack = [1, 2, 3, 4, 5];
    for (const d of daysBack) {
      const dt = new Date(Date.now() - d * 86400000).toISOString().slice(0, 10);
      await query(
        `INSERT INTO attendance_records (tenant_id, school_id, user_id, user_role, board_code, academic_year, class_level, section_name, subject_name, attendance_date, status, remarks, marked_by)
         VALUES ($1,$2,$3,'student','TN_STATE','2026-27',10,'A','Daily Roll',$4,$5,'',$6)`,
        [t1, s1, ananyaId, dt, d === 3 ? "late" : "present", mayaId]
      );
      await query(
        `INSERT INTO attendance_records (tenant_id, school_id, user_id, user_role, board_code, academic_year, class_level, section_name, subject_name, attendance_date, status, remarks, marked_by)
         VALUES ($1,$2,$3,'student','CBSE','2026-27',11,'A','Daily Roll',$4,'present','',$5)`,
        [t1, s1, kabirId, dt, rohanId]
      );
    }
  }

  // 7. Subscription Plans (No fake payment success!)
  const planCount = await query("SELECT COUNT(*) AS cnt FROM subscription_plans");
  if (Number(planCount.rows[0]?.cnt || 0) === 0) {
    const plans = [
      ["learner_free", "Learner Starter", "learner", 0, "monthly", 1, 250, 50, ["Access assigned curriculum", "AI Tutor (50 credits/mo)", "Assessments & progress tracking"]],
      ["family_plus", "Family Plus", "family", 499, "monthly", 4, 2048, 300, ["Up to 3 linked students", "Parent Portal analytics", "AI Tutor (300 credits/mo)"]],
      ["school_standard", "School Standard", "school", 14999, "monthly", 500, 10240, 2000, ["Multi-board Classes 9–12", "Role-based portals", "Tamper-evident audit ledger", "Admin AI Video Studio"]],
      ["institution_pro", "Institution Enterprise", "institution", 39999, "monthly", 2500, 102400, 10000, ["Multi-campus tenancy", "Dedicated storage & SSO-ready", "Priority AI rendering queue"]],
      ["ai_video_addon", "AI Concept Video Pack", "addon", 2499, "monthly", 0, 5120, 1000, ["+1,000 monthly AI credits", "+5 GB rendered video storage"]],
    ];
    for (const [code, name, type, price, cycle, seats, stor, credits, feats] of plans) {
      await query(
        `INSERT INTO subscription_plans (code, name, target_type, price_inr, billing_cycle, seat_limit, storage_limit_mb, ai_credits_monthly, features_json)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [code, name, type, price, cycle, seats, stor, credits, JSON.stringify(feats)]
      );
    }
    await query(
      `INSERT INTO tenant_subscriptions (tenant_id, plan_code, status, seat_limit, storage_limit_mb, ai_credits_monthly, ai_credits_used, current_period_start, current_period_end, payment_provider)
       VALUES ($1,'school_standard','trial',500,10240,2000,14,'2026-12-01','2027-01-31','not_configured')`,
      [t1]
    );
  }

  // 8. Sample Notifications & Content Request
  const notifCount = await query("SELECT COUNT(*) AS cnt FROM notifications");
  if (Number(notifCount.rows[0]?.cnt || 0) === 0) {
    await query(
      `INSERT INTO notifications (tenant_id, user_id, event_type, title, body, link_page)
       VALUES ($1,$2,'chapter_locked','Chapter 2 Requires >70.00% Mastery','Complete the Chapter 1 Mastery Check with strictly more than 70.00% to unlock Refraction & Lenses automatically.','assessments')`,
      [t1, ananyaId]
    );
    await query(
      `INSERT INTO notifications (tenant_id, user_id, event_type, title, body, link_page)
       VALUES ($1,$2,'parent_digest','Weekly Progress Available','View Ananya Sharma''s attendance, marks, and chapter unlock status in the Parent Portal.','parent')`,
      [t1, parentId]
    );
    await query(
      `INSERT INTO notifications (tenant_id, user_id, event_type, title, body, link_page)
       VALUES ($1,$2,'content_governance','Content Governance Policy Active','Official videos & resources are managed exclusively by authorized Content Administrators. Teachers can submit Content Requests anytime.','videos')`,
      [t1, contentAdminId]
    );
  }

  const crCount = await query("SELECT COUNT(*) AS cnt FROM content_requests");
  if (Number(crCount.rows[0]?.cnt || 0) === 0) {
    await query(
      `INSERT INTO content_requests (tenant_id, request_type, title, description, board_code, academic_year, class_level, subject_name, chapter_title, status, requested_by)
       VALUES ($1,'new_video','Request animated diagram for Snell''s Law','Please generate and review an official concept video demonstrating prism dispersion for TN State Class 10 demo learners.','TN_STATE','2026-27',10,'Science (DEMO)','Refraction & Lenses (DEMO)','open',$2)`,
      [t1, mayaId]
    );
  }

  // Support ticket sample
  const stCount = await query("SELECT COUNT(*) AS cnt FROM support_tickets");
  if (Number(stCount.rows[0]?.cnt || 0) === 0) {
    await query(
      `INSERT INTO support_tickets (tenant_id, user_id, category, subject, description, priority, status)
       VALUES ($1,$2,'curriculum','Enable official syllabus import for 2026-27','Requesting documentation on CSV columns for verified official syllabus upload.','normal','open')`,
      [t1, mayaId]
    );
  }

  // Notice: Silence unused var warning
  void coordId;
}
