import { Router } from "express";
import { z } from "zod";
import { pool } from "../../config/database.js";
import { authenticate } from "../../middleware/auth.middleware.js";
import { requireTenant } from "../../middleware/tenant.middleware.js";
import { requireRoles } from "../../middleware/role.middleware.js";
import { requireTenantPermissions } from "../../middleware/permission.middleware.js";

const router = Router();

router.use(authenticate, requireTenant);

router.use((_req,res,next) => {
    res.setHeader("Cache-Control","private, no-store");
    next();
});

const uuid = z.string().uuid();

router.get(
    "/notifications",
    requireTenantPermissions("NOTIFICATION_VIEW"),
    async (req,res) => {

        const result = await pool.query(`
            SELECT
                notification_id,
                notification_type,
                title,
                message,
                reference_type,
                reference_id,
                is_read,
                read_at,
                created_at
            FROM communication.notifications
            WHERE user_id = $1
            ORDER BY created_at DESC
            LIMIT 100
        `,[req.auth!.userId]);

        res.json({
            success:true,
            data:result.rows
        });
    }
);

router.get(
    "/notifications/unread-count",
    requireTenantPermissions("NOTIFICATION_VIEW"),
    async (req,res) => {

        const result = await pool.query(`
            SELECT COUNT(*)::integer AS unread_count
            FROM communication.notifications
            WHERE user_id = $1
              AND is_read IS NOT TRUE
        `,[req.auth!.userId]);

        res.json({
            success:true,
            data:result.rows[0]
        });
    }
);

router.patch(
    "/notifications/:id/read",
    requireTenantPermissions("NOTIFICATION_VIEW"),
    async (req,res) => {

        const id = uuid.parse(req.params.id);

        const result = await pool.query(`
            UPDATE communication.notifications
            SET is_read = TRUE,
                read_at = COALESCE(
                    read_at,CURRENT_TIMESTAMP
                )
            WHERE notification_id = $1
              AND user_id = $2
            RETURNING notification_id
        `,[id,req.auth!.userId]);

        res.status(result.rowCount ? 200 : 404).json({
            success:!!result.rowCount
        });
    }
);

router.patch(
    "/notifications/read-all",
    requireTenantPermissions("NOTIFICATION_VIEW"),
    async (req,res) => {

        const result = await pool.query(`
            UPDATE communication.notifications
            SET is_read = TRUE,
                read_at = CURRENT_TIMESTAMP
            WHERE user_id = $1
              AND is_read IS NOT TRUE
        `,[req.auth!.userId]);

        res.json({
            success:true,
            updated:result.rowCount
        });
    }
);

router.get(
    "/conversations",
    requireTenantPermissions("MESSAGE_SEND"),
    async (req,res) => {

        const result = await pool.query(`
            SELECT DISTINCT
                c.conversation_id,
                c.conversation_title,
                c.conversation_type,
                c.created_at
            FROM communication.conversations c
            JOIN communication.conversation_members m
              ON m.conversation_id = c.conversation_id
            JOIN school.schools sc
              ON sc.school_id = c.school_id
            WHERE m.user_id = $1
              AND m.left_at IS NULL
              AND sc.tenant_id = $2
              AND sc.status = 'ACTIVE'
            ORDER BY c.created_at DESC
            LIMIT 100
        `,[
            req.auth!.userId,
            req.auth!.tenantId
        ]);

        res.json({
            success:true,
            data:result.rows
        });
    }
);

router.get(
    "/conversations/:id/messages",
    requireTenantPermissions("MESSAGE_SEND"),
    async (req,res) => {

        const id = uuid.parse(req.params.id);

        const result = await pool.query(`
            SELECT
                msg.message_id,
                msg.sender_id,
                msg.message_text,
                msg.sent_at
            FROM communication.messages msg
            JOIN communication.conversations c
              ON c.conversation_id = msg.conversation_id
            JOIN school.schools sc
              ON sc.school_id = c.school_id
            WHERE c.conversation_id = $1
              AND sc.tenant_id = $3
              AND sc.status = 'ACTIVE'
              AND msg.is_deleted IS NOT TRUE
              AND EXISTS (
                  SELECT 1
                  FROM communication.conversation_members m
                  WHERE m.conversation_id = c.conversation_id
                    AND m.user_id = $2
                    AND m.left_at IS NULL
                    AND msg.sent_at >= m.joined_at
              )
            ORDER BY msg.sent_at DESC
            LIMIT 100
        `,[
            id,
            req.auth!.userId,
            req.auth!.tenantId
        ]);

        res.json({
            success:true,
            data:result.rows
        });
    }
);

router.post(
    "/conversations/:id/messages",
    requireTenantPermissions("MESSAGE_SEND"),
    async (req,res) => {

        const id = uuid.parse(req.params.id);

        const body = z.object({
            message:z.string().trim().min(1).max(5000)
        }).strict().parse(req.body);

        const result = await pool.query(`
            INSERT INTO communication.messages (
                conversation_id,
                sender_id,
                message_text
            )
            SELECT c.conversation_id,$2,$4
            FROM communication.conversations c
            JOIN school.schools sc
              ON sc.school_id = c.school_id
            WHERE c.conversation_id = $1
              AND sc.tenant_id = $3
              AND sc.status = 'ACTIVE'
              AND EXISTS (
                  SELECT 1
                  FROM communication.conversation_members m
                  WHERE m.conversation_id = c.conversation_id
                    AND m.user_id = $2
                    AND m.left_at IS NULL
              )
              AND NOT EXISTS (
                  SELECT 1
                  FROM communication.conversation_members m
                  JOIN identity.users u
                    ON u.user_id = m.user_id
                  WHERE m.conversation_id = c.conversation_id
                    AND m.left_at IS NULL
                    AND u.tenant_id IS DISTINCT FROM $3::uuid
              )
            RETURNING message_id,sent_at
        `,[
            id,
            req.auth!.userId,
            req.auth!.tenantId,
            body.message
        ]);

        res.status(result.rowCount ? 201 : 404).json({
            success:!!result.rowCount,
            data:result.rows[0] ?? null
        });
    }
);

router.get(
    "/support/tickets",
    requireTenantPermissions("SUPPORT_TICKET_CREATE"),
    async (req,res) => {

        const result = await pool.query(`
            SELECT
                ticket_id,
                subject,
                description,
                priority,
                status,
                created_at,
                resolved_at
            FROM communication.support_tickets
            WHERE created_by = $1
            ORDER BY created_at DESC
            LIMIT 100
        `,[req.auth!.userId]);

        res.json({
            success:true,
            data:result.rows
        });
    }
);

router.post(
    "/support/tickets",
    requireTenantPermissions("SUPPORT_TICKET_CREATE"),
    async (req,res) => {

        const body = z.object({
            subject:z.string().trim().min(3).max(250),
            description:z.string().trim().min(10).max(10000)
        }).strict().parse(req.body);

        const result = await pool.query(`
            INSERT INTO communication.support_tickets (
                created_by,
                subject,
                description,
                priority,
                status
            )
            VALUES ($1,$2,$3,'NORMAL','OPEN')
            RETURNING ticket_id,status,created_at
        `,[
            req.auth!.userId,
            body.subject,
            body.description
        ]);

        res.status(201).json({
            success:true,
            data:result.rows[0]
        });
    }
);

router.get(
    "/support/tickets/:id/replies",
    requireTenantPermissions("SUPPORT_TICKET_CREATE"),
    async (req,res) => {

        const id = uuid.parse(req.params.id);

        const result = await pool.query(`
            SELECT
                r.reply_id,
                r.replied_by,
                r.reply_text,
                r.created_at
            FROM communication.support_ticket_replies r
            JOIN communication.support_tickets t
              ON t.ticket_id = r.ticket_id
            WHERE t.ticket_id = $1
              AND t.created_by = $2
            ORDER BY r.created_at
            LIMIT 200
        `,[id,req.auth!.userId]);

        res.json({
            success:true,
            data:result.rows
        });
    }
);

router.get(
    "/billing/subscriptions",
    requireRoles("SCHOOL_ADMIN"),
    requireTenantPermissions("BILLING_MANAGE"),
    async (req,res) => {

        const result = await pool.query(`
            SELECT
                subscription_id,
                plan_id,
                start_date,
                end_date,
                agreed_price,
                currency_code,
                auto_renew,
                subscription_status
            FROM billing.subscriptions
            WHERE tenant_id = $1
            ORDER BY created_at DESC
            LIMIT 100
        `,[req.auth!.tenantId]);

        res.json({
            success:true,
            data:result.rows
        });
    }
);

router.get(
    "/billing/invoices",
    requireRoles("SCHOOL_ADMIN"),
    requireTenantPermissions("BILLING_MANAGE"),
    async (req,res) => {

        const result = await pool.query(`
            SELECT
                invoice_id,
                invoice_number,
                invoice_date,
                due_date,
                subtotal,
                tax_amount,
                discount_amount,
                total_amount,
                currency_code,
                invoice_status
            FROM billing.invoices
            WHERE tenant_id = $1
              AND invoice_status <> 'DRAFT'
            ORDER BY invoice_date DESC
            LIMIT 100
        `,[req.auth!.tenantId]);

        res.json({
            success:true,
            data:result.rows
        });
    }
);

export default router;
