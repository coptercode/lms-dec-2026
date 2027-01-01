# CurioVault LMS — Secure Learning Studio for Grades 9–12

A complete, security-first **Learning Management System** built for **Grades 9–12 students, teachers, and administrators**, featuring **NotebookLM-style AI Audio Podcasts, HD Explainer Videos, Flip Flashcards, Study Packs, and Cited Source Q&A** — available to **both students and teachers**.

---

## Quick Start (Zero-Setup SQLite Mode)

> Requires **Node.js 22+** (uses Node's built-in `node:sqlite` automatically when PostgreSQL is not configured, and seamlessly switches to PostgreSQL when `DATABASE_URL` is set!).

```bash
# 1. Backend
cd backend
npm install
npm start          # Starts API + built React app on http://localhost:8000

# 2. Frontend (optional dev server with hot reload)
cd ../frontend
npm install
npm run dev        # http://localhost:5173 (proxies /api -> localhost:8000)
```

For real offline spoken voice on Linux, install `espeak-ng` (`sudo apt-get install -y espeak-ng`). On Windows, SAPI is auto-detected. On macOS, `say` is auto-detected.

### Optional: PostgreSQL + Local Ollama AI
```bash
# Start PostgreSQL bound to localhost only
docker compose up -d

# Optional: Pull local Ollama model for richer AI scripts & scenes
ollama pull qwen2.5:7b

# Copy backend/.env.example -> backend/.env and set DATABASE_URL + AUDIT_SECRET
```

---

## Demo Evaluation Accounts (Real `scrypt`-Hashed Passwords)

| Portal | Name | Email | Password |
| :--- | :--- | :--- | :--- |
| **Student** (Grade 10) | Ananya Sharma | `ananya.s@curiovault.edu` | `LearnBio#2026` |
| **Student** (Grade 11) | Kabir Mehta | `kabir.m@curiovault.edu` | `LearnCode#2026` |
| **Teacher** (Bio/History) | Prof. Maya Patel | `maya.patel@curiovault.edu` | `TeachSci#2026` |
| **Teacher** (Physics/CS) | Prof. Rohan Verma | `rohan.verma@curiovault.edu` | `TeachTech#2026` |
| **Admin** (Security) | Dr. Meera Nair | `admin@curiovault.edu` | `AdminVault#2026` |

*(You can also click the quick-fill chips on the Login page!)*

---

## Complete Security Architecture (OWASP-Aligned)

Every vulnerability from the starter prototype has been resolved with defense-in-depth controls:

1. **Authentication & Sessions** — Removed `x-user` header spoofing completely. Uses salted `scrypt` (`N=16384`, `r=8`, `p=1`) + `crypto.timingSafeEqual` constant-time checks, dummy timing normalization for unknown emails, and 256-bit opaque session tokens stored **SHA-256 hashed** in DB inside **`HttpOnly`, `SameSite=Lax`** cookies.
2. **Real TOTP Two-Factor Auth (RFC 6238)** — Built-in 2FA setup wizard with Base32 secret, 6-digit rotating codes (±1 clock skew window), and 8 single-use hashed recovery codes.
3. **CSRF Double-Submit Protection** — Every mutating API call (`POST`/`PUT`/`PATCH`/`DELETE`) requires a matching `X-CSRF-Token` header.
4. **RBAC & Resource Isolation (BOLA/IDOR Defense)** — Enforced across Student, Teacher, and Admin portals. Private student documents return `404 Not Found` to unauthorized users. Quiz answer keys are never sent to students prior to submission.
5. **Protected Media Streaming (No Static `/media`)** — Replaced unauthenticated `express.static("media")` with `/api/media/documents/:id/:kind` checking auth + enrollment/ownership, with HTTP `206 Partial Content` Range streaming, `Cache-Control: private, no-store`, and `nosniff`.
6. **Hardened File Uploads** — Extension allowlist (`.txt`, `.md`, `.pdf`, `.docx`), **magic-byte signature verification** (`%PDF-`, `PK\x03\x04`, UTF-8 null-byte check), UUID randomized filenames, canonical path containment checks, heuristic payload scanning, and **SHA-256 integrity checksum verification** on every download.
7. **Brute-Force Protection & Rate Limiting** — Sliding-window rate limits per endpoint group + automatic account lockout after configurable failed attempts.
8. **HTTP Security Headers & Hardening** — Strict `Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, COOP/CORP, strict CORS origin checking, and sanitized error responses (zero stack trace leaks).
9. **Tamper-Evident Audit Logging** — Every security action is recorded with an **HMAC-SHA256 hash chain** (`prev_hash` → `entry_hash`). Admins can verify the entire chain and export CSV logs with spreadsheet **formula-injection escaping**.
10. **SVG & XSS Escaping** — Full 5-character XML escaping (`& < > " '`) in video slide generation + React auto-escaping across all views.

---

## LMS & Grades 9–12 Curiosity Features

- **Student Learning Hub**: Daily *Curiosity Spark* riddle, learning streak counter, XP & Level progression, badges, upcoming deadlines, and illustrated course cards.
- **Courses & Interactive Lessons**: Structured modules, "Did You Know?" fun facts, key takeaways, XP completion rewards, and 6-character teacher **Join Codes** (try `HIS104` as Kabir!).
- **NotebookLM Studio (Both Students & Teachers)**:
  - **Audio Podcast Overview**: Two-host script (*Maya* & *Arjun*) synthesized to real dual-voice MP3 with synced transcript & live highlighted browser reading!
  - **HD 1280×720 Explainer Video**: Sequential animated SVG→PNG slide cards with progress bar and real spoken voiceover encoded to `faststart` H.264/AAC MP4.
  - **Interactive Study Pack**: Summary, "Why This Matters", glossary, 3D flip flashcards, self-check quiz, and Teacher 1-click *Publish as Official Course Quiz*.
  - **Cited Source Q&A**: Strictly grounded answers quoting exact sentences from the selected document.
- **Assignments & Grading Console**: Student text submissions, teacher review/scoring/feedback, and XP rewards.
- **Mastery Quizzes**: Server-graded MCQs with instant explanations and teacher Quick Quiz builder.
- **Class Q&A & Announcements**: Moderated curiosity threads, upvotes, replies, and school-wide/course notices.
- **Admin Security & Governance Portal**: Security Posture gauge, live 8-point *Run Security Self-Check*, RBAC user provisioning/role editing/suspension/unlock/reset, global session killer, hash-chain audit viewer & CSV export, and configurable security policies.

---

## Team Credits & Built-in Verification
Run `node backend/test-tts.js` to test local voice synthesis independently, or sign in as Admin (`admin@curiovault.edu`) and click **Run Security Self-Check** inside the **Admin Security Portal** to verify all live protections.
