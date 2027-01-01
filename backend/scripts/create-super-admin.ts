
import 'dotenv/config'
import bcrypt from 'bcrypt'
import prisma from '../src/prisma'

async function createSuperAdmin() {
  try {
    const name = process.env.SUPER_ADMIN_NAME
    const email = process.env.SUPER_ADMIN_EMAIL?.trim().toLowerCase()
    const password = process.env.SUPER_ADMIN_PASSWORD

    if (!name || !email || !password) {
      throw new Error('Super Admin environment variables are missing')
    }

    if (password.length < 12) {
      throw new Error('Super Admin password must contain at least 12 characters')
    }

    const existingUser = await prisma.user.findUnique({
      where: { email },
    })

    if (existingUser) {
      throw new Error('This email already exists. No account was changed.')
    }

    const passwordHash = await bcrypt.hash(password, 12)

    const admin = await prisma.user.create({
      data: {
        name,
        email,
        passwordHash,
        role: 'PLATFORM_SUPER_ADMIN',
        isActive: true,
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
      },
    })

    console.log('Super Admin created successfully!')
    console.log(admin)
  } catch (error) {
    console.error('Super Admin creation failed:', error)
    process.exitCode = 1
  } finally {
    await prisma.$disconnect()
  }
}

createSuperAdmin()
