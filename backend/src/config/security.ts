import "dotenv/config";
import argon2 from "argon2";
import jwt from "jsonwebtoken";
import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";

const securitySchema = z.object({
  JWT_ACCESS_SECRET: z.string().min(64),
  JWT_REFRESH_SECRET: z.string().min(64),

  JWT_ISSUER: z.string().default("advanced-lms"),
  JWT_AUDIENCE: z.string().default("advanced-lms-api"),

  ARGON2_MEMORY_COST: z.coerce.number()
    .int().min(19456).max(262144).default(65536),

  ARGON2_TIME_COST: z.coerce.number()
    .int().min(2).max(10).default(3),

  ARGON2_PARALLELISM: z.coerce.number()
    .int().min(1).max(4).default(1)
});

const parsed = securitySchema.safeParse(process.env);

if (!parsed.success) {
  throw new Error("Invalid authentication configuration");
}

const config = parsed.data;

if (config.JWT_ACCESS_SECRET === config.JWT_REFRESH_SECRET) {
  throw new Error("JWT secrets must be different");
}

export const securityConfig = {
  accessSecret: config.JWT_ACCESS_SECRET,
  refreshSecret: config.JWT_REFRESH_SECRET,
  issuer: config.JWT_ISSUER,
  audience: config.JWT_AUDIENCE,
  accessTokenLifetime: 900,
  refreshTokenLifetime: 604800
};

export async function hashPassword(
  password: string
): Promise<string> {
  return argon2.hash(password, {
    type: argon2.argon2id,
    memoryCost: config.ARGON2_MEMORY_COST,
    timeCost: config.ARGON2_TIME_COST,
    parallelism: config.ARGON2_PARALLELISM
  });
}

export async function verifyPassword(
  passwordHash: string,
  password: string
): Promise<boolean> {
  try {
    return await argon2.verify(passwordHash, password);
  } catch {
    return false;
  }
}

export function generateAccessToken(
  userId: string,
  sessionId: string
): string {
  return jwt.sign(
    {
      sessionId,
      tokenType: "access"
    },
    securityConfig.accessSecret,
    {
      algorithm: "HS256",
      subject: userId,
      issuer: securityConfig.issuer,
      audience: securityConfig.audience,
      expiresIn: securityConfig.accessTokenLifetime,
      jwtid: randomUUID()
    }
  );
}

export function generateRefreshToken(
  userId: string,
  sessionId: string
): string {
  return jwt.sign(
    {
      sessionId,
      tokenType: "refresh"
    },
    securityConfig.refreshSecret,
    {
      algorithm: "HS256",
      subject: userId,
      issuer: securityConfig.issuer,
      audience: securityConfig.audience,
      expiresIn: securityConfig.refreshTokenLifetime,
      jwtid: randomUUID()
    }
  );
}

const tokenSchema = z.object({
  sub: z.string().uuid(),
  sessionId: z.string().uuid(),
  tokenType: z.enum(["access", "refresh"]),
  exp: z.number().int(),
  jti: z.string().uuid()
});

export function verifyAccessToken(token: string) {
  const decoded = jwt.verify(
    token,
    securityConfig.accessSecret,
    {
      algorithms: ["HS256"],
      issuer: securityConfig.issuer,
      audience: securityConfig.audience
    }
  );

  const payload = tokenSchema.parse(decoded);

  if (payload.tokenType !== "access") {
    throw new Error("Invalid access token");
  }

  return payload;
}

export function verifyRefreshToken(token: string) {
  const decoded = jwt.verify(
    token,
    securityConfig.refreshSecret,
    {
      algorithms: ["HS256"],
      issuer: securityConfig.issuer,
      audience: securityConfig.audience
    }
  );

  const payload = tokenSchema.parse(decoded);

  if (payload.tokenType !== "refresh") {
    throw new Error("Invalid refresh token");
  }

  return payload;
}

export function hashToken(token: string): string {
  return createHash("sha256")
    .update(token)
    .digest("hex");
}