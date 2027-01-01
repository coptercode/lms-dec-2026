
import express from 'express'
import cors from 'cors'
import dotenv from 'dotenv'
import prisma from './prisma'

import authRoutes from './routes/auth.routes'
import adminRoutes from './routes/admin.routes'

dotenv.config()

const app = express()
const PORT = process.env.PORT || 5000

// Middleware
app.use(cors())
app.use(express.json())

// API Routes
app.use('/api/auth', authRoutes)
app.use('/api/admin', adminRoutes)

// Backend Home
app.get('/', (_req, res) => {
  res.send('Welcome to AVORA Backend!')
})

// Health Check
app.get('/api/health', (_req, res) => {
  res.json({
    success: true,
    message: 'AVORA Backend is running successfully!',
  })
})

// Start Server
async function startServer() {
  try {
    await prisma.$connect()
    console.log('AVORA Database connected successfully!')

    app.listen(PORT, () => {
      console.log(`AVORA Backend running at http://localhost:${PORT}`)
    })
  } catch (error) {
    console.error('Backend startup failed:', error)
    await prisma.$disconnect()
    process.exit(1)
  }
}

startServer()
