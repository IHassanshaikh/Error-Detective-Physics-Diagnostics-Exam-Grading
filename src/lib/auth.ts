import crypto from "crypto";
import argon2 from "argon2";
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import type { PrismaClient } from "@prisma/client";
import { isVercelTemporaryDb, prisma } from "./prisma";
import type { UserRole } from "@/types";

const SESSION_COOKIE_NAME = "ed_session";

export function isAuthSecretConfigured(): boolean {
  if (process.env.NODE_ENV !== "production") return true;
  const secret = process.env.AUTH_SECRET;
  return Boolean(secret && secret.length >= 32 && !secret.startsWith("replace-with"));
}

function getSecretKey(): Uint8Array {
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.length < 32 || secret.startsWith("replace-with")) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("AUTH_SECRET must be set to a random string of at least 32 characters in production.");
    }
    return new TextEncoder().encode("error-detective-local-dev-secret-change-in-prod-32chars");
  }
  return new TextEncoder().encode(secret);
}

export interface SessionPayload {
  userId: string;
  email: string;
  name: string;
  role: UserRole;
  studentProfileId?: string;
  examinerProfileId?: string;
}

export async function hashPassword(password: string): Promise<string> {
  return argon2.hash(password, {
    type: argon2.argon2id,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  });
}

export async function verifyPassword(hash: string, password: string): Promise<boolean> {
  try {
    return await argon2.verify(hash, password);
  } catch {
    return false;
  }
}

export async function createSessionToken(payload: SessionPayload): Promise<string> {
  return new SignJWT(payload as unknown as Record<string, unknown>)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(getSecretKey());
}

export async function verifySessionToken(token: string): Promise<SessionPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getSecretKey());
    return payload as unknown as SessionPayload;
  } catch {
    return null;
  }
}

export async function setSessionCookie(payload: SessionPayload): Promise<void> {
  const token = await createSessionToken(payload);
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: process.env.NODE_ENV === "production",
    maxAge: 60 * 60 * 24 * 7,
  });
}

export async function clearSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE_NAME);
}

export async function getCurrentSession(): Promise<SessionPayload | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;
  return verifySessionToken(token);
}

/**
 * Ensures a verified JWT session maps to existing user/profile rows on the active
 * ephemeral /tmp SQLite instance (reconciling stale IDs by email or recreating a
 * newly registered user from another serverless instance).
 */
export async function resolveSessionInDatabase(
  session: SessionPayload,
  client: PrismaClient = prisma
): Promise<SessionPayload> {
  const byId = await client.user.findUnique({
    where: { id: session.userId },
    include: { studentProfile: true, examinerProfile: true },
  });
  if (byId) {
    return {
      ...session,
      studentProfileId: byId.studentProfile?.id ?? session.studentProfileId,
      examinerProfileId: byId.examinerProfile?.id ?? session.examinerProfileId,
    };
  }

  const byEmail = await client.user.findUnique({
    where: { email: session.email },
    include: { studentProfile: true, examinerProfile: true },
  });
  if (byEmail) {
    return {
      ...session,
      userId: byEmail.id,
      studentProfileId: byEmail.studentProfile?.id ?? session.studentProfileId,
      examinerProfileId: byEmail.examinerProfile?.id ?? session.examinerProfileId,
    };
  }

  try {
    const placeholderHash = await hashPassword(crypto.randomUUID());
    const created = await client.user.create({
      data: {
        id: session.userId,
        name: session.name,
        email: session.email,
        passwordHash: placeholderHash,
        role: session.role,
        ...(session.role === "STUDENT"
          ? {
              studentProfile: {
                create: {
                  ...(session.studentProfileId ? { id: session.studentProfileId } : {}),
                  gradeLevel: "Undergraduate",
                },
              },
            }
          : {
              examinerProfile: {
                create: {
                  ...(session.examinerProfileId ? { id: session.examinerProfileId } : {}),
                  department: "Physics",
                  institution: "Academic Department",
                },
              },
            }),
      },
      include: { studentProfile: true, examinerProfile: true },
    });

    return {
      ...session,
      userId: created.id,
      studentProfileId: created.studentProfile?.id ?? session.studentProfileId,
      examinerProfileId: created.examinerProfile?.id ?? session.examinerProfileId,
    };
  } catch (err) {
    const raced = await client.user.findUnique({
      where: { email: session.email },
      include: { studentProfile: true, examinerProfile: true },
    });
    if (raced) {
      return {
        ...session,
        userId: raced.id,
        studentProfileId: raced.studentProfile?.id ?? session.studentProfileId,
        examinerProfileId: raced.examinerProfile?.id ?? session.examinerProfileId,
      };
    }
    throw err;
  }
}

export async function requireAuth(allowedRole?: UserRole): Promise<SessionPayload> {
  const session = await getCurrentSession();
  if (!session) {
    throw new Error("UNAUTHORIZED");
  }
  if (allowedRole && session.role !== allowedRole) {
    throw new Error("FORBIDDEN");
  }
  if (isVercelTemporaryDb()) {
    return resolveSessionInDatabase(session);
  }
  return session;
}

export async function getUserWithProfile(userId: string) {
  return prisma.user.findUnique({
    where: { id: userId },
    include: {
      studentProfile: true,
      examinerProfile: true,
    },
  });
}
