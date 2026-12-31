import { Router, Response } from "express";
import { z } from "zod";
import { pool } from "../../config/database.js";
import { authenticate } from "../../middleware/auth.middleware.js";
import { requireTenant } from "../../middleware/tenant.middleware.js";
import { requireRoles } from "../../middleware/role.middleware.js";

const router = Router();

router.use(
    authenticate,
    requireTenant,
    requireRoles(
        "TEACHER",
        "ACADEMIC_COORDINATOR",
        "SCHOOL_ADMIN"
    )
);

router.use((_req,res,next) => {
    res.setHeader("Cache-Control","private, no-store");
    next();
});

const uuid = z.string().uuid();

function respond(res:Response,data:any) {

    const codes:Record<string,number> = {
        CREATED:201,
        GRADED:200,
        RECORDED:200,
        FINALIZED:200,
        FORBIDDEN:403,
        NOT_FOUND:404,
        INVALID_INPUT:400,
        INVALID_STATE:409,
        ALREADY_EXISTS:409,
        INCOMPLETE:409
    };

    const code = codes[data.status] ?? 500;

    res.status(code).json({
        success:code < 300,
        data
    });
}

router.post("/assignments/create",async (req,res) => {

    const b = z.object({
        sectionId:uuid,
        classSubjectId:uuid,
        title:z.string().trim().min(3).max(200),
        instructions:z.string().max(20000),
        type:z.enum([
            "HOMEWORK","PROJECT","PRACTICAL",
            "WORKSHEET","CASE_STUDY"
        ]),
        totalMarks:z.number().min(1).max(1000),
        dueDate:z.string().datetime({offset:true})
    }).strict().parse(req.body);

    const r = await pool.query(`
        SELECT assignment.create_faculty_assignment(
            $1,$2,$3,$4,$5,$6,$7,$8,$9
        ) AS data
    `,[
        req.auth!.userId,
        req.auth!.tenantId,
        b.sectionId,
        b.classSubjectId,
        b.title,
        b.instructions,
        b.type,
        b.totalMarks,
        b.dueDate
    ]);

    respond(res,r.rows[0].data);
});

router.post("/assignments/grade",async (req,res) => {

    const b = z.object({
        submissionId:uuid,
        marks:z.number().min(0).max(1000),
        feedback:z.string().max(5000)
    }).strict().parse(req.body);

    const r = await pool.query(`
        SELECT assignment.grade_student_submission(
            $1,$2,$3,$4,$5
        ) AS data
    `,[
        req.auth!.userId,
        req.auth!.tenantId,
        b.submissionId,
        b.marks,
        b.feedback
    ]);

    respond(res,r.rows[0].data);
});

router.post("/attendance/create",async (req,res) => {

    const b = z.object({
        sectionId:uuid,
        classSubjectId:uuid,
        date:z.string().date()
    }).strict().parse(req.body);

    const r = await pool.query(`
        SELECT attendance.create_subject_session(
            $1,$2,$3,$4,$5
        ) AS data
    `,[
        req.auth!.userId,
        req.auth!.tenantId,
        b.sectionId,
        b.classSubjectId,
        b.date
    ]);

    respond(res,r.rows[0].data);
});

router.post("/attendance/mark",async (req,res) => {

    const b = z.object({
        sessionId:uuid,
        enrolmentId:uuid,
        status:z.enum([
            "PRESENT","ABSENT","LATE",
            "EXCUSED","HALF_DAY"
        ])
    }).strict().parse(req.body);

    const r = await pool.query(`
        SELECT attendance.mark_student_attendance(
            $1,$2,$3,$4,$5
        ) AS data
    `,[
        req.auth!.userId,
        req.auth!.tenantId,
        b.sessionId,
        b.enrolmentId,
        b.status
    ]);

    respond(res,r.rows[0].data);
});

router.post("/attendance/finalize",async (req,res) => {

    const b = z.object({
        sessionId:uuid
    }).strict().parse(req.body);

    const r = await pool.query(`
        SELECT attendance.finalize_subject_session(
            $1,$2,$3
        ) AS data
    `,[
        req.auth!.userId,
        req.auth!.tenantId,
        b.sessionId
    ]);

    respond(res,r.rows[0].data);
});

export default router;
