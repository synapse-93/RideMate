import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { normalizeUsername, USERNAME_REGEX } from "@/lib/username";
import { sendPushToUsers } from "@/lib/pushServer";

export const dynamic = "force-dynamic";

const createSosSchema = z.object({
  rideId: z.string().min(1).optional(),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  accuracyMeters: z.number().min(0).max(100_000).optional(),
  note: z.string().trim().max(300).optional(),
  targetUsernames: z.array(z.string().trim().min(1).max(32)).max(5).optional(),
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

    const { rideId, lat, lng, accuracyMeters, note, targetUsernames } =
      parsed.data;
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

    // Add explicit ad-hoc @username emergency recipients if provided
    const normalizedTargets = Array.from(
      new Set(
        (targetUsernames ?? [])
          .map(normalizeUsername)
          .filter((u) => USERNAME_REGEX.test(u))
      )
    );
    const unmatchedUsernames: string[] = [];

    if (normalizedTargets.length > 0) {
      const matchedUsers = await prisma.user.findMany({
        where: { username: { in: normalizedTargets } },
        select: { id: true, username: true },
      });
      const foundSet = new Set(
        matchedUsers
          .map((u) => u.username?.toLowerCase())
          .filter((v): v is string => Boolean(v))
      );
      for (const u of matchedUsers) {
        recipientIds.add(u.id);
      }
      for (const requestedHandle of normalizedTargets) {
        if (!foundSet.has(requestedHandle)) {
          unmatchedUsernames.push(requestedHandle);
        }
      }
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

    if (recipientList.length > 0) {
      const senderLabel = user.username
        ? `${user.fullName} (@${user.username})`
        : user.fullName;
      await sendPushToUsers(recipientList, {
        type: "SOS_CALL",
        title: `URGENT SOS Call: ${senderLabel}`,
        body: `Tap Answer & Locate · Pin (${lat.toFixed(4)}, ${lng.toFixed(4)})`,
        url: rideId ? `/rides/${rideId}` : "/trips",
        sosEventId: sosEvent.id,
      });
    }

    return NextResponse.json(
      { sosEvent, unmatchedUsernames },
      { status: 201 }
    );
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

    if (existing.userId !== user.id && user.role !== "ADMIN") {
      return NextResponse.json(
        { error: "Only the SOS sender or an admin can resolve this alert." },
        { status: 403 }
      );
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
