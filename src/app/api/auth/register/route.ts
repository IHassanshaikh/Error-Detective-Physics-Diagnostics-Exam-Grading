import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { hashPassword, setSessionCookie, isAuthSecretConfigured } from "@/lib/auth";
import { registerSchema } from "@/lib/validation";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = registerSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { name, email, password, role, rollNumber, gradeLevel, department, institution } =
      parsed.data;

    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      return NextResponse.json({ error: "Email already registered" }, { status: 409 });
    }

    const passwordHash = await hashPassword(password);

    const user = await prisma.user.create({
      data: {
        name,
        email,
        passwordHash,
        role,
        ...(role === "STUDENT"
          ? {
              studentProfile: {
                create: {
                  rollNumber: rollNumber ?? null,
                  gradeLevel: gradeLevel ?? "Undergraduate",
                },
              },
            }
          : {
              examinerProfile: {
                create: {
                  department: department ?? "Physics",
                  institution: institution ?? "Academic Department",
                },
              },
            }),
      },
      include: {
        studentProfile: true,
        examinerProfile: true,
      },
    });

    await setSessionCookie({
      userId: user.id,
      email: user.email,
      name: user.name,
      role: user.role as "STUDENT" | "EXAMINER",
      studentProfileId: user.studentProfile?.id,
      examinerProfileId: user.examinerProfile?.id,
    });

    return NextResponse.json(
      {
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
          studentProfileId: user.studentProfile?.id,
          examinerProfileId: user.examinerProfile?.id,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("Register error:", err);
    if (!isAuthSecretConfigured()) {
      return NextResponse.json(
        { error: "Server configuration error: AUTH_SECRET (32+ chars) must be configured." },
        { status: 500 }
      );
    }
    return NextResponse.json({ error: "Registration failed" }, { status: 500 });
  }
}
