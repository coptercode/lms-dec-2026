import { z } from "zod";

export const loginSchema = z.object({
  email: z.string()
    .trim()
    .email("Invalid email address")
    .max(254),

  password: z.string()
    .min(1, "Password is required")
    .max(128)
}).strict();

export const refreshTokenSchema = z.object({
  refreshToken: z.string()
    .min(1, "Refresh token is required")
    .max(4096)
}).strict();

export const changePasswordSchema = z.object({
  currentPassword: z.string()
    .min(1)
    .max(128),

  newPassword: z.string()
    .min(12, "Password must contain at least 12 characters")
    .max(128)
}).strict().refine(
  (data) => data.currentPassword !== data.newPassword,
  {
    message: "New password must be different",
    path: ["newPassword"]
  }
);