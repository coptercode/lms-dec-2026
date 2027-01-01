import { hashPassword } from "../../config/security.js";
import { Router } from "express";
import { z } from "zod";
import { pool } from "../../config/database.js";
import { authenticate } from "../../middleware/auth.middleware.js";
import { requireTenant } from "../../middleware/tenant.middleware.js";
import { requireRoles } from "../../middleware/role.middleware.js";
import { requireTenantPermissions } from "../../middleware/permission.middleware.js";

const router = Router();

router.use(
    authenticate,
    requireTenant,
    requireRoles("SCHOOL_ADMIN")
    
);

router.use((_req,res,next) => {
    res.setHeader("Cache-Control","private, no-store");
    next();
});

router.get("/dashboard",requireTenantPermissions("USER_VIEW"),async (req,res) => {

    const result = await pool.query(`
        SELECT
            (
                SELECT COUNT(*)::integer
                FROM identity.users
                WHERE tenant_id = $1
            ) AS total_users,

            (
                SELECT COUNT(*)::integer
                FROM identity.users
                WHERE tenant_id = $1
                  AND account_status = 'ACTIVE'
            ) AS active_users,

            (
                SELECT COUNT(*)::integer
                FROM identity.users
                WHERE tenant_id = $1
                  AND account_status = 'BLOCKED'
            ) AS blocked_users,

            (
                SELECT COUNT(*)::integer
                FROM school.schools
                WHERE tenant_id = $1
                  AND status = 'ACTIVE'
            ) AS active_schools,

            (
                SELECT COUNT(DISTINCT e.student_id)::integer
                FROM school.student_enrolments e
                JOIN school.schools sc
                  ON sc.school_id = e.school_id
                WHERE sc.tenant_id = $1
                  AND e.status = 'ACTIVE'
            ) AS active_students
    `,[req.auth!.tenantId]);

    res.json({
        success:true,
        data:result.rows[0]
    });
});

router.get("/users",requireTenantPermissions("USER_VIEW"),async (req,res) => {

    const query = z.object({
        search:z.string().trim().max(100).optional(),
        limit:z.coerce.number().int().min(1).max(100).default(50),
        offset:z.coerce.number().int().min(0).default(0)
    }).strict().parse(req.query);

    const result = await pool.query(`
        SELECT
            u.user_id,
            u.first_name,
            u.last_name,
            u.email,
            u.account_status,
            u.email_verified,
            u.created_at
        FROM identity.users u
        WHERE u.tenant_id = $1
          AND (
              $2::text IS NULL
              OR u.email ILIKE '%' || $2 || '%'
              OR u.first_name ILIKE '%' || $2 || '%'
          )
        ORDER BY u.created_at DESC,u.user_id
        LIMIT $3 OFFSET $4
    `,[
        req.auth!.tenantId,
        query.search ?? null,
        query.limit,
        query.offset
    ]);

    res.json({
        success:true,
        count:result.rowCount,
        data:result.rows
    });
});

router.get("/role-summary",requireTenantPermissions("USER_VIEW"),async (req,res) => {

    const result = await pool.query(`
        SELECT
            r.role_name,
            COUNT(DISTINCT u.user_id)::integer AS user_count
        FROM identity.users u
        JOIN identity.user_roles ur
          ON ur.user_id = u.user_id
        JOIN identity.roles r
          ON r.role_id = ur.role_id
        WHERE u.tenant_id = $1
        GROUP BY r.role_name
        ORDER BY r.role_name
    `,[req.auth!.tenantId]);

    res.json({
        success:true,
        data:result.rows
    });
});

router.patch("/users/:userId/status",requireTenantPermissions("USER_UPDATE"),async (req,res) => {

    const userId = z.string().uuid().parse(req.params.userId);

    const body = z.object({
        status:z.enum([
            "ACTIVE","INACTIVE","BLOCKED"
        ])
    }).strict().parse(req.body);

    const result = await pool.query(`
        SELECT identity.admin_change_user_status(
            $1,$2,$3,$4
        ) AS data
    `,[
        req.auth!.userId,
        req.auth!.tenantId,
        userId,
        body.status
    ]);

    const data = result.rows[0].data;

    const codes:Record<string,number> = {
        UPDATED:200,
        FORBIDDEN:403,
        NOT_FOUND:404,
        INVALID_INPUT:400
    };

    res.status(codes[data.status] ?? 500).json({
        success:data.status === "UPDATED",
        data
    });
});

router.post("/users",requireTenantPermissions("USER_CREATE"),async (req,res) => {

    const body = z.object({
        firstName:z.string().trim().min(1).max(100),
        lastName:z.string().trim().max(100).optional(),
        email:z.string().trim().email().max(254),
        password:z.string().min(12).max(128),
        role:z.enum([
            "STUDENT",
            "PARENT",
            "TEACHER"
        ])
    }).strict().parse(req.body);

    const passwordHash = await hashPassword(
        body.password
    );

    const result = await pool.query(`
        SELECT identity.admin_create_user(
            $1,$2,$3,$4,$5,$6,$7
        ) AS data
    `,[
        req.auth!.userId,
        req.auth!.tenantId,
        body.firstName,
        body.lastName ?? null,
        body.email,
        passwordHash,
        body.role
    ]);

    const data = result.rows[0].data;

    const codes:Record<string,number> = {
        CREATED:201,
        FORBIDDEN:403,
        INVALID_INPUT:400,
        INVALID_ROLE:400,
        EMAIL_EXISTS:409,
        CONFLICT:409
    };

    res.status(codes[data.status] ?? 500).json({
        success:data.status === "CREATED",
        data
    });
});


function onboardingResponse(res:any,data:any) {

    const codes:Record<string,number> = {
        CREATED:201,
        ALLOCATED:200,
        VERIFIED:200,
        FORBIDDEN:403,
        NOT_FOUND:404,
        INVALID_INPUT:400,
        ALREADY_EXISTS:409,
        SECTION_FULL:409,
        CONFLICT:409
    };

    const code = codes[data.status] ?? 500;

    res.status(code).json({
        success:code < 300,
        data
    });
}

router.post("/enrolments",requireTenantPermissions("STUDENT_MANAGE"),async (req,res) => {

    const b = z.object({
        studentId:z.string().uuid(),
        sectionId:z.string().uuid(),
        admissionNumber:z.string().trim().min(1).max(50)
    }).strict().parse(req.body);

    const r = await pool.query(`
        SELECT school.admin_enrol_student(
            $1,$2,$3,$4,$5
        ) AS data
    `,[
        req.auth!.userId,
        req.auth!.tenantId,
        b.studentId,
        b.sectionId,
        b.admissionNumber
    ]);

    onboardingResponse(res,r.rows[0].data);
});


router.post("/parent-links",requireTenantPermissions("STUDENT_MANAGE"),async (req,res) => {

    const b = z.object({
        parentId:z.string().uuid(),
        studentId:z.string().uuid(),
        relationship:z.enum([
            "FATHER","MOTHER","GUARDIAN","OTHER"
        ]),
        primaryContact:z.boolean().default(false)
    }).strict().parse(req.body);

    const r = await pool.query(`
        SELECT school.admin_link_parent(
            $1,$2,$3,$4,$5,$6
        ) AS data
    `,[
        req.auth!.userId,
        req.auth!.tenantId,
        b.parentId,
        b.studentId,
        b.relationship,
        b.primaryContact
    ]);

    onboardingResponse(res,r.rows[0].data);
});


router.post("/parent-links/:id/verify",requireTenantPermissions("STUDENT_MANAGE"),async (req,res) => {

    const id = z.string().uuid().parse(req.params.id);

    const r = await pool.query(`
        SELECT school.admin_verify_parent(
            $1,$2,$3
        ) AS data
    `,[
        req.auth!.userId,
        req.auth!.tenantId,
        id
    ]);

    onboardingResponse(res,r.rows[0].data);
});


router.post("/teacher-allocations",requireTenantPermissions("TEACHER_MANAGE"),async (req,res) => {

    const b = z.object({
        teacherId:z.string().uuid(),
        sectionId:z.string().uuid(),
        classSubjectId:z.string().uuid()
    }).strict().parse(req.body);

    const r = await pool.query(`
        SELECT school.admin_allocate_teacher(
            $1,$2,$3,$4,$5
        ) AS data
    `,[
        req.auth!.userId,
        req.auth!.tenantId,
        b.teacherId,
        b.sectionId,
        b.classSubjectId
    ]);

    onboardingResponse(res,r.rows[0].data);
});

export default router;



