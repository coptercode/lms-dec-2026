
import { Request, Response, NextFunction } from 'express'
import jwt, { JwtPayload } from 'jsonwebtoken'
import prisma from '../prisma'

interface TokenPayload extends JwtPayload {
  id: string
  role: string
}

interface AuthenticatedUser {
  id: string
  role: string
}

export async function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const authorization = req.headers.authorization

    if (!authorization || !authorization.startsWith('Bearer ')) {
      res.status(401).json({
        success: false,
        message: 'Valid Bearer token required',
      })
      return
    }

    const token = authorization.slice(7)
    const secret = process.env.JWT_SECRET

    if (!secret) {
      res.status(500).json({
        success: false,
        message: 'Authentication configuration error',
      })
      return
    }

    const decoded = jwt.verify(token, secret)

    if (
      typeof decoded === 'string' ||
      typeof (decoded as TokenPayload).id !== 'string'
    ) {
      res.status(401).json({
        success: false,
        message: 'Invalid token payload',
      })
      return
    }

    const payload = decoded as TokenPayload

    const user = await prisma.user.findUnique({
      where: { id: payload.id },
      select: {
        id: true,
        role: true,
        isActive: true,
      },
    })

    if (!user || !user.isActive) {
      res.status(401).json({
        success: false,
        message: 'User account is inactive or does not exist',
      })
      return
    }

    res.locals.user = {
      id: user.id,
      role: user.role,
    } satisfies AuthenticatedUser

    next()
  } catch (error) {
    console.error('Authentication error:', error)

    res.status(401).json({
      success: false,
      message: 'Invalid or expired token',
    })
  }
}

export function requireRole(...allowedRoles: string[]) {
  return (
    _req: Request,
    res: Response,
    next: NextFunction,
  ): void => {
    const user = res.locals.user as AuthenticatedUser | undefined

    if (!user) {
      res.status(401).json({
        success: false,
        message: 'Authentication required',
      })
      return
    }

    if (!allowedRoles.includes(user.role)) {
      res.status(403).json({
        success: false,
        message: 'You do not have permission to access this resource',
      })
      return
    }

    next()
  }
}
