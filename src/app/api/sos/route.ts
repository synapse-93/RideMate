import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

const createSosSchema = z.object({
  rideId: z.string().min(1).optional(),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  accuracyMeters: z.number().min(0).max(100_000).optional(),
  note: z.string().trim().max(300).optional(),
});

const resolveSosSchema = z.object({
  sosId: z.string().min(1),
});

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const rawBody: unknown = await request.json();
    const parsed = createSosSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid SOS payload" },
        { status: 400 }
      );
    }

    const { rideId, lat, lng, accuracyMeters, note } = parsed.data;
    const recipientIds = new Set<string>();

    if (rideId) {
      const ride = await prisma.ride.findUnique({
        where: { id: rideId },
        include: {
          requests: {
            where: { status: { in: ["ACCEPTED", "PENDING"] } },
            select: { passengerId: true, status: true },
          },
        },
      });

      if (!ride) {
        return NextResponse.json({ error: "Ride not found." }, { status: 404 });
      }

      const participantIds = new Set<string>([
        ride.driverId,
        ...ride.requests.map((r) => r.passengerId),
      ]);

      if (!participantIds.has(user.id) && user.role !== "ADMIN") {
        return NextResponse.json(
          { error: "Only active ride participants can trigger in-ride SOS." },
          { status: 403 }
        );
      }

      // Include driver + accepted co-riders in SOS delivery
      recipientIds.add(ride.driverId);
      for (const req of ride.requests) {
        if (req.status === "ACCEPTED") {
          recipientIds.add(req.passengerId);
        }
      }
    }

    // Add all ACTIVE trusted contacts of the sender
    const trustedContacts = await prisma.trustedContact.findMany({
      where: { userId: user.id, status: "ACTIVE" },
      select: { contactUserId: true },
    });
    for (const tc of trustedContacts) {
      recipientIds.add(tc.contactUserId);
    }

    // Add all ADMIN users
    const admins = await prisma.user.findMany({
      where: { role: "ADMIN" },
      select: { id: true },
    });
    for (const admin of admins) {
      recipientIds.add(admin.id);
    }

    recipientIds.delete(user.id);

    const recipientList = Array.from(recipientIds);

    const sosEvent = await prisma.$transaction(async (tx) => {
      const created = await tx.sosEvent.create({
        data: {
          rideId: rideId ?? null,
          userId: user.id,
          lat,
          lng,
          accuracyMeters: accuracyMeters ?? null,
          note:
            note ||
            (rideId
              ? "Emergency SOS triggered during active ride."
              : "Emergency SOS triggered by student."),
          status: "ACTIVE",
          resolved: false,
          deliveries:
            recipientList.length > 0
              ? {
                  create: recipientList.map((recipientId) => ({
                    recipientId,
                    channel: "IN_APP",
                    status: "SENT",
                  })),
                }
              : undefined,
        },
        include: {
          user: {
            select: {
              id: true,
              username: true,
              fullName: true,
              emergencyContactName: true,
              emergencyContactPhone: true,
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

      if (recipientList.length > 0) {
        const senderLabel = user.username
          ? `${user.fullName} (@${user.username})`
          : user.fullName;

        await tx.notification.createMany({
          data: recipientList.map((recipientId) => ({
            userId: recipientId,
            type: "SOS_ALERT",
            title: "URGENT: Emergency SOS Call",
            body: `${senderLabel} triggered an SOS alert at (${lat.toFixed(4)}, ${lng.toFixed(4)}).`,
            linkUrl: rideId ? `/rides/${rideId}` : "/trips",
          })),
        });
      }

      return created;
    });

    return NextResponse.json({ sosEvent }, { status: 201 });
  } catch (error: unknown) {
    console.error("POST /api/sos error:", error);
    return NextResponse.json(
      { error: "Failed to log SOS event." },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const rawBody: unknown = await request.json();
    const parsed = resolveSosSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid SOS id" }, { status: 400 });
    }

    const existing = await prisma.sosEvent.findUnique({
      where: { id: parsed.data.sosId },
      select: { id: true, userId: true },
    });
    if (!existing) {
      return NextResponse.json({ error: "SOS event not found" }, { status: 404 });
    }

    const updated = await prisma.sosEvent.update({
      where: { id: parsed.data.sosId },
      data: {
        resolved: true,
        status: "RESOLVED",
        resolvedAt: new Date(),
      },
    });

    return NextResponse.json({ sosEvent: updated });
  } catch (error: unknown) {
    console.error("PATCH /api/sos error:", error);
    return NextResponse.json(
      { error: "Failed to resolve SOS event." },
      { status: 500 }
    );
  }
}
