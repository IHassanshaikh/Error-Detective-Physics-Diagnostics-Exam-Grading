import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { verifyPassword, setSessionCookie, isAuthSecretConfigured } from "@/lib/auth";
import { loginSchema } from "@/lib/validation";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid credentials format" },
        { status: 400 }
      );
    }

    const { email, password } = parsed.data;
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
