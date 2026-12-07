import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { verifyPassword, setSessionCookie, isAuthSecretConfigured } from "@/lib/auth";
import { loginSchema, parseJsonBody } from "@/lib/validation";
import { clientIp, rateLimit, resetRateLimit } from "@/lib/rateLimit";

const LOGIN_LIMIT = 8;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;

export async function POST(req: NextRequest) {
  try {
    const raw = await parseJsonBody(req);
    if (!raw.ok) {
      return NextResponse.json({ error: "Invalid JSON request body" }, { status: 400 });
    }
    const parsed = loginSchema.safeParse(raw.data);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid credentials format" },
        { status: 400 }
      );
    }

    const { email, password } = parsed.data;
    const ip = clientIp(req.headers);
    const limiterKeys = [`login:ip:${ip}`, `login:acct:${email}`];
    const limits = limiterKeys.map((k) => rateLimit(k, k.includes(":ip:") ? LOGIN_LIMIT * 3 : LOGIN_LIMIT, LOGIN_WINDOW_MS));
    const blocked = limits.find((l) => !l.allowed);
    if (blocked) {
      return NextResponse.json(
        { error: "Too many sign-in attempts. Please wait and try again." },
        { status: 429, headers: { "Retry-After": String(blocked.retryAfterSeconds) } }
      );
    }
    const user = await prisma.user.findUnique({
      where: { email },
      include: {
        studentProfile: true,
        examinerProfile: true,
      },
    });

    if (!user || !(await verifyPassword(user.passwordHash, password))) {
      return NextResponse.json({ error: "Invalid email or password" }, { status: 401 });
    }

    resetRateLimit(`login:acct:${email}`);
    await setSessionCookie({
      userId: user.id,
      email: user.email,
      name: user.name,
      role: user.role as "STUDENT" | "EXAMINER",
      studentProfileId: user.studentProfile?.id,
      examinerProfileId: user.examinerProfile?.id,
    });

    return NextResponse.json({
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        studentProfileId: user.studentProfile?.id,
        examinerProfileId: user.examinerProfile?.id,
      },
    });
  } catch (err) {
    console.error("Login error:", err);
    if (!isAuthSecretConfigured()) {
      return NextResponse.json(
        { error: "Server configuration error: AUTH_SECRET (32+ chars) must be configured." },
        { status: 500 }
      );
    }
    return NextResponse.json({ error: "Login failed" }, { status: 500 });
  }
}
