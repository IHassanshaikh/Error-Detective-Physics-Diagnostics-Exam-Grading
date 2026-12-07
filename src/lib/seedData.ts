import type { PrismaClient } from "@prisma/client";
import argon2 from "argon2";

export async function seedDatabase(prisma: PrismaClient): Promise<void> {
  // 1. Seed checking modes
  const modes = [
    {
      mode: "STRICT",
      label: "Strict",
      description:
        "Formal examination mode: requires exact units, derivation steps, and full calculation accuracy.",
      requireUnits: true,
      penalizeMissingSteps: true,
      allowAlternativeMethods: true,
      rewardPartialReasoning: false,
      penalizePresentation: true,
      preventRepeatedDeductions: false,
      calculationPartialFactor: 0.0,
      unitPartialFactor: 0.0,
    },
    {
      mode: "BALANCED",
      label: "Balanced",
      description:
        "Recommended default: rewards correct methodology, partial working, and prevents repeated propagated deductions.",
      requireUnits: true,
      penalizeMissingSteps: false,
      allowAlternativeMethods: true,
      rewardPartialReasoning: true,
      penalizePresentation: false,
      preventRepeatedDeductions: true,
      calculationPartialFactor: 0.5,
      unitPartialFactor: 0.0,
    },
    {
      mode: "LENIENT",
      label: "Lenient",
      description:
        "Formative learning mode: prioritizes conceptual understanding and rewards partial reasoning.",
      requireUnits: false,
      penalizeMissingSteps: false,
      allowAlternativeMethods: true,
      rewardPartialReasoning: true,
      penalizePresentation: false,
      preventRepeatedDeductions: true,
      calculationPartialFactor: 0.75,
      unitPartialFactor: 0.5,
    },
  ];

  for (const m of modes) {
    await prisma.checkingModeConfig.upsert({
      where: { mode: m.mode },
      create: m,
      update: m,
    });
  }

  // 2. Demo Examiner & Student
  const examinerHash = await argon2.hash("Examiner@123", { type: argon2.argon2id });
  const studentHash = await argon2.hash("Student@123", { type: argon2.argon2id });

  const examinerUser = await prisma.user.upsert({
    where: { email: "examiner@errordetective.edu" },
    create: {
      id: "demo-examiner-user",
      name: "Dr. Elena Vance",
      email: "examiner@errordetective.edu",
      passwordHash: examinerHash,
      role: "EXAMINER",
      examinerProfile: {
        create: {
          id: "demo-examiner-profile",
          department: "Department of Physics",
          institution: "Institute of Applied Mechanics",
          defaultMode: "BALANCED",
        },
      },
    },
    update: {},
    include: { examinerProfile: true },
  });

  const studentUser = await prisma.user.upsert({
    where: { email: "student@errordetective.edu" },
    create: {
      id: "demo-student-user",
      name: "Aarav Sharma",
      email: "student@errordetective.edu",
      passwordHash: studentHash,
      role: "STUDENT",
      studentProfile: {
        create: {
          id: "demo-student-profile",
          rollNumber: "PHY-2026-042",
          gradeLevel: "Undergraduate Year 1",
          targetSubject: "Newtonian Mechanics",
          preferredMode: "BALANCED",
        },
      },
    },
    update: {},
    include: { studentProfile: true },
  });

  // 3. Seed Practice Questions
  const practiceCount = await prisma.practiceQuestion.count();
  if (practiceCount === 0) {
    await prisma.practiceQuestion.createMany({
      data: [
        {
          topic: "Newtonian Mechanics",
          targetCategory: "SIGN_ERROR",
          difficulty: "MEDIUM",
          title: "Incline Plane with Kinetic Friction",
          questionText:
            "A 5 kg block slides down a 30° frictionless-free incline with kinetic friction f_k = 4 N opposing motion. Find its acceleration.",
          expectedFormula: "F_net = m*g*sin(theta) - f_k",
          expectedAnswer: "4.1 m/s^2",
          hint: "Draw a Free-Body Diagram first. Since the block slides down, friction points UP the incline (negative relative to motion).",
        },
        {
          topic: "Newtonian Mechanics",
          targetCategory: "CALCULATION_ERROR",
          difficulty: "EASY",
          title: "Newton's Second Law Isolation",
          questionText:
            "A net horizontal force of 10 N acts on a 2 kg crate resting on a smooth floor. Calculate the resulting acceleration.",
          expectedFormula: "F = m*a",
          expectedAnswer: "5 m/s^2",
          hint: "Isolate 'a' by dividing net force F by mass m: a = F / m.",
        },
        {
          topic: "Newtonian Mechanics",
          targetCategory: "UNIT_ERROR",
          difficulty: "EASY",
          title: "Momentum Impulse Conversion",
          questionText:
            "A 500 g ball accelerates at 4 m/s^2. What net force acts on the ball in Newtons?",
          expectedFormula: "F = m*a",
          expectedAnswer: "2 N",
          hint: "Convert mass from grams (500 g) to kilograms (0.5 kg) before multiplying by acceleration.",
        },
      ],
    });
  }

  // 4. Seed Sample 4-Question Examination if none exists
  const existingExam = await prisma.exam.findFirst({
    where: { examinerId: examinerUser.examinerProfile!.id },
  });

  if (!existingExam) {
    await prisma.exam.create({
      data: {
        id: "demo-midterm-exam",
        examinerId: examinerUser.examinerProfile!.id,
        title: "Midterm Assessment: Newtonian Mechanics",
        subject: "Physics - Newtonian Mechanics",
        batch: "PHY-101 Section A",
        description: "Covers Newton's laws, free-body diagrams, inclined planes, and kinematics.",
        totalMarks: 40,
        checkingMode: "BALANCED",
        status: "ACTIVE",
        questions: {
          create: [
            {
              questionNumber: 1,
              questionText:
                "A 2 kg block is pushed with a net horizontal force of 10 N. Find its acceleration.",
              maximumMarks: 10,
              expectedFormula: "F = m*a",
              expectedAnswer: "5 m/s^2",
              topic: "Newton's Second Law",
              difficulty: "EASY",
              rubrics: {
                create: [
                  { criterionName: "Formula", description: "State F = ma", maximumMarks: 2, expectedEvidence: "F = ma" },
                  { criterionName: "Substitution", description: "Substitute F=10, m=2", maximumMarks: 2, expectedEvidence: "10 = 2a" },
                  { criterionName: "Calculation", description: "Divide 10 by 2", maximumMarks: 2, expectedEvidence: "a = 10/2" },
                  { criterionName: "Final Answer", description: "Numerical answer 5", maximumMarks: 2, expectedEvidence: "5" },
                  { criterionName: "Units", description: "Include m/s^2", maximumMarks: 1, expectedEvidence: "m/s^2" },
                  { criterionName: "Explanation", description: "Clear steps", maximumMarks: 1, expectedEvidence: "Step layout" },
                ],
              },
            },
            {
              questionNumber: 2,
              questionText:
                "A 5 kg block slides down a 30° incline with kinetic friction f_k = 4 N. Find its acceleration (g = 9.8 m/s^2).",
              maximumMarks: 10,
              expectedFormula: "F_net = m*g*sin(theta) - f_k",
              expectedAnswer: "4.1 m/s^2",
              topic: "Forces & Friction",
              difficulty: "MEDIUM",
              rubrics: {
                create: [
                  { criterionName: "Formula", description: "Net force along incline", maximumMarks: 3, expectedEvidence: "mg sin(theta) - f_k" },
                  { criterionName: "Substitution", description: "Correct sign for friction", maximumMarks: 2, expectedEvidence: "5*9.8*sin(30) - 4" },
                  { criterionName: "Calculation", description: "Compute net force and divide by m", maximumMarks: 2, expectedEvidence: "20.5 / 5" },
                  { criterionName: "Final Answer", description: "4.1 m/s^2", maximumMarks: 2, expectedEvidence: "4.1" },
                  { criterionName: "Units", description: "SI units m/s^2", maximumMarks: 1, expectedEvidence: "m/s^2" },
                ],
              },
            },
            {
              questionNumber: 3,
              questionText:
                "A car accelerates uniformly from rest at 3 m/s^2 for 6 s. Find the distance covered.",
              maximumMarks: 15,
              expectedFormula: "s = u*t + 0.5*a*t^2",
              expectedAnswer: "54 m",
              topic: "Kinematics",
              difficulty: "MEDIUM",
              rubrics: {
                create: [
                  { criterionName: "Formula", description: "Kinematic equation", maximumMarks: 4, expectedEvidence: "s = ut + 0.5at^2" },
                  { criterionName: "Substitution", description: "u=0, a=3, t=6", maximumMarks: 4, expectedEvidence: "0.5*3*36" },
                  { criterionName: "Calculation", description: "Evaluate 54", maximumMarks: 4, expectedEvidence: "54" },
                  { criterionName: "Final Answer", description: "54 m", maximumMarks: 2, expectedEvidence: "54 m" },
                  { criterionName: "Units", description: "Meters (m)", maximumMarks: 1, expectedEvidence: "m" },
                ],
              },
            },
            {
              questionNumber: 4,
              questionText:
                "Draw and label the free-body diagram of a 10 kg box suspended at rest by a vertical rope, and find tension T.",
              maximumMarks: 5,
              expectedFormula: "T = m*g",
              expectedAnswer: "98 N",
              topic: "Free-Body Diagrams",
              difficulty: "EASY",
              rubrics: {
                create: [
                  { criterionName: "Formula", description: "Equilibrium condition T - mg = 0", maximumMarks: 2, expectedEvidence: "T = mg" },
                  { criterionName: "Calculation", description: "10 * 9.8", maximumMarks: 2, expectedEvidence: "98" },
                  { criterionName: "Units", description: "Newtons (N)", maximumMarks: 1, expectedEvidence: "N" },
                ],
              },
            },
          ],
        },
        studentExams: {
          create: {
            studentId: studentUser.studentProfile!.id,
            status: "ASSIGNED",
          },
        },
      },
    });
  }
}
