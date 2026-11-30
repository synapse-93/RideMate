import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const sosEvent = await prisma.sosEvent.findUnique({
    where: { id },
    include: {
      user: {
        select: {
          id: true,
          username: true,
          fullName: true,
        },
      },
      deliveries: {
        include: {
          recipient: {
            select: {
              id: true,
              username: true,
              fullName: true,
            },
          },
        },
        orderBy: { createdAt: "asc" },
      },
    },
  });

  if (!sosEvent) {
    return NextResponse.json({ error: "SOS event not found." }, { status: 404 });
  }

  const isRecipient = sosEvent.deliveries.some(
    (d) => d.recipientId === user.id
  );
  if (
    sosEvent.userId !== user.id &&
    !isRecipient &&
    user.role !== "ADMIN"
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  return NextResponse.json({ sosEvent });
}

export async function PATCH(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const sosEvent = await prisma.sosEvent.findUnique({
    where: { id },
    select: { id: true, userId: true },
  });

  if (!sosEvent) {
    return NextResponse.json({ error: "SOS event not found." }, { status: 404 });
  }

  if (sosEvent.userId !== user.id && user.role !== "ADMIN") {
    return NextResponse.json(
      { error: "Only the SOS sender or an admin can resolve this alert." },
      { status: 403 }
    );
  }

  const updated = await prisma.sosEvent.update({
    where: { id },
    data: {
      status: "RESOLVED",
      resolved: true,
      resolvedAt: new Date(),
    },
  });

  return NextResponse.json({ sosEvent: updated });
}
