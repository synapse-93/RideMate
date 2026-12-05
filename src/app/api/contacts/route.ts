import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { normalizeUsername, USERNAME_REGEX } from "@/lib/username";

export const dynamic = "force-dynamic";

const MAX_TRUSTED_CONTACTS = 3;

const addContactSchema = z.object({
  username: z
    .string()
    .transform(normalizeUsername)
    .refine(
      (val) => USERNAME_REGEX.test(val),
      "Enter a valid @username (3–20 characters)"
    ),
  relationLabel: z
    .string()
    .trim()
    .min(1)
    .max(40)
    .optional(),
});

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const [contacts, trustedBy] = await Promise.all([
    prisma.trustedContact.findMany({
      where: { userId: user.id },
      include: {
        contactUser: {
          select: {
            id: true,
            username: true,
            fullName: true,
            idVerificationStatus: true,
          },
        },
      },
      orderBy: { createdAt: "asc" },
    }),
    prisma.trustedContact.findMany({
      where: { contactUserId: user.id, status: "ACTIVE" },
      include: {
        user: {
          select: {
            id: true,
            username: true,
            fullName: true,
            idVerificationStatus: true,
          },
        },
      },
      orderBy: { createdAt: "asc" },
    }),
  ]);

  return NextResponse.json({ contacts, trustedBy });
}

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const rawBody: unknown = await request.json();
    const parsed = addContactSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid username" },
        { status: 400 }
      );
    }

    const { username, relationLabel } = parsed.data;

    const existingCount = await prisma.trustedContact.count({
      where: { userId: user.id },
    });
    if (existingCount >= MAX_TRUSTED_CONTACTS) {
      return NextResponse.json(
        { error: `You can add up to ${MAX_TRUSTED_CONTACTS} trusted SOS contacts.` },
        { status: 400 }
      );
    }

    const targetUser = await prisma.user.findUnique({
      where: { username },
      select: {
        id: true,
        username: true,
        fullName: true,
        idVerificationStatus: true,
      },
    });

    if (!targetUser) {
      return NextResponse.json(
        { error: `No verified student found with @${username}.` },
        { status: 404 }
      );
    }

    if (targetUser.id === user.id) {
      return NextResponse.json(
        { error: "You cannot add yourself as an emergency contact." },
        { status: 400 }
      );
    }

    const duplicate = await prisma.trustedContact.findUnique({
      where: {
        userId_contactUserId: {
          userId: user.id,
          contactUserId: targetUser.id,
        },
      },
    });

    if (duplicate) {
      return NextResponse.json(
        { error: `@${username} is already in your SOS contacts.` },
        { status: 409 }
      );
    }

    const contact = await prisma.trustedContact.create({
      data: {
        userId: user.id,
        contactUserId: targetUser.id,
        relationLabel: relationLabel ?? "Emergency Contact",
        status: "ACTIVE",
      },
      include: {
        contactUser: {
          select: {
            id: true,
            username: true,
            fullName: true,
            idVerificationStatus: true,
          },
        },
      },
    });

    await prisma.notification.create({
      data: {
        userId: targetUser.id,
        type: "TRUSTED_CONTACT_ADDED",
        title: "Added as SOS Contact",
        body: `${user.fullName}${user.username ? ` (@${user.username})` : ""} added you as a trusted emergency contact.`,
        linkUrl: "/profile",
      },
    });

    return NextResponse.json({ contact }, { status: 201 });
  } catch (error: unknown) {
    console.error("POST /api/contacts error:", error);
    return NextResponse.json(
      { error: "Failed to add trusted contact." },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  if (!id) {
    return NextResponse.json(
      { error: "Contact id query parameter is required." },
      { status: 400 }
    );
  }

  const deleted = await prisma.trustedContact.deleteMany({
    where: { id, userId: user.id },
  });

  if (deleted.count === 0) {
    return NextResponse.json(
      { error: "Trusted contact not found." },
      { status: 404 }
    );
  }

  return NextResponse.json({ ok: true });
}
