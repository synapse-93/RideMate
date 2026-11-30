import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { normalizeUsername } from "@/lib/username";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const rawQuery = searchParams.get("q") ?? "";
  const cleaned = normalizeUsername(rawQuery);

  if (cleaned.length < 1) {
    return NextResponse.json({ users: [] });
  }

  const users = await prisma.user.findMany({
    where: {
      id: { not: user.id },
      username: {
        not: null,
        contains: cleaned,
        mode: "insensitive",
      },
      emailVerified: true,
    },
    select: {
      id: true,
      username: true,
      fullName: true,
      idVerificationStatus: true,
    },
    orderBy: { username: "asc" },
    take: 8,
  });

  return NextResponse.json({ users });
}
