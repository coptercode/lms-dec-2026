
import { Router } from 'express'
import bcrypt from 'bcrypt'
import prisma from '../prisma'
import { requireAuth, requireRole } from '../middleware/auth'

const router = Router()

// Only Super Admin can access these APIs
router.use(requireAuth, requireRole('PLATFORM_SUPER_ADMIN'))

// 1. Super Admin Dashboard Statistics
router.get('/dashboard', async (_req, res) => {
  try {
    const [
      totalSchools,
      activeSchools,
      totalUsers,
      totalTeachers,
      totalStudents,
      totalSchoolAdmins,
    ] = await Promise.all([
      prisma.school.count(),
      prisma.school.count({ where: { isActive: true } }),
      prisma.user.count(),
      prisma.user.count({ where: { role: 'TEACHER' } }),
      prisma.user.count({ where: { role: 'STUDENT' } }),
      prisma.user.count({ where: { role: 'SCHOOL_ADMIN' } }),
    ])

    return res.json({
      success: true,
      dashboard: {
        totalSchools,
        activeSchools,
        totalUsers,
        totalTeachers,
        totalStudents,
        totalSchoolAdmins,
      },
    })
  } catch (error) {
    console.error('Dashboard error:', error)
    return res.status(500).json({
      success: false,
      message: 'Failed to load dashboard',
    })
  }
})

// 2. Get All Schools
router.get('/schools', async (_req, res) => {
  try {
    const schools = await prisma.school.findMany({
      include: {
        board: true,
        _count: {
          select: { users: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    })

    return res.json({
      success: true,
      schools,
    })
  } catch (error) {
    console.error('School list error:', error)
    return res.status(500).json({
      success: false,
      message: 'Failed to fetch schools',
    })
  }
})

// 3. Create School and its School Admin
router.post('/schools', async (req, res) => {
  try {
    const {
      schoolName,
      schoolEmail,
      phone,
      address,
      boardCode,
      adminName,
      adminEmail,
      adminPassword,
    } = req.body

    if (
      !schoolName?.trim() ||
      !boardCode ||
      !adminName?.trim() ||
      !adminEmail?.trim() ||
      !adminPassword
    ) {
      return res.status(400).json({
        success: false,
        message: 'School, board and admin details are required',
      })
    }

    const boardNames = {
      TAMIL_NADU_STATE_BOARD: 'Tamil Nadu State Board',
      CBSE: 'CBSE',
      ICSE: 'ICSE',
      ISC: 'ISC',
    } as const

    if (!(boardCode in boardNames)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid board selection',
      })
    }

    if (adminPassword.length < 12) {
      return res.status(400).json({
        success: false,
        message: 'Admin password must contain at least 12 characters',
      })
    }

    const normalizedAdminEmail = adminEmail.trim().toLowerCase()
    const normalizedSchoolEmail = schoolEmail?.trim()
      ? schoolEmail.trim().toLowerCase()
      : null

    const existingAdmin = await prisma.user.findUnique({
      where: { email: normalizedAdminEmail },
    })

    if (existingAdmin) {
      return res.status(409).json({
        success: false,
        message: 'Admin email already exists',
      })
    }

    const passwordHash = await bcrypt.hash(adminPassword, 12)

    const result = await prisma.$transaction(async (tx) => {
      const board = await tx.board.upsert({
        where: { code: boardCode },
        update: {},
        create: {
          code: boardCode,
          name: boardNames[boardCode as keyof typeof boardNames],
        },
      })

      const school = await tx.school.create({
        data: {
          name: schoolName.trim(),
          email: normalizedSchoolEmail,
          phone: phone?.trim() || null,
          address: address?.trim() || null,
          boardId: board.id,
        },
      })

      const admin = await tx.user.create({
        data: {
          name: adminName.trim(),
          email: normalizedAdminEmail,
          passwordHash,
          role: 'SCHOOL_ADMIN',
          schoolId: school.id,
          isActive: true,
        },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
        },
      })

      return { school, admin }
    })

    return res.status(201).json({
      success: true,
      message: 'School and School Admin created successfully',
      data: result,
    })
  } catch (error) {
    console.error('School creation error:', error)

    return res.status(500).json({
      success: false,
      message: 'Failed to create school',
    })
  }
})

export default router
