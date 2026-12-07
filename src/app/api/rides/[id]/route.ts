import { NextResponse } from "next/server";
import { z } from "zod";
import type { RideStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { canAccessWomenOnlyRides } from "@/lib/matching";
import { sendPushToUsers } from "@/lib/pushServer";

export const dynamic = "force-dynamic";

const patchRideSchema = z
  .object({
    status: z
      .enum(["OPEN", "CONFIRMED", "IN_PROGRESS", "COMPLETED", "CANCELLED"])
      .optional(),
    liveLat: z.number().min(-90).max(90).optional(),
    liveLng: z.number().min(-180).max(180).optional(),
  })
  .refine(
    (d) =>
      d.status !== undefined ||
      (d.liveLat !== undefined && d.liveLng !== undefined),
    { message: "Provide a status update or liveLat/liveLng coordinates." }
  );

const ALLOWED_TRANSITIONS: Record<RideStatus, ReadonlyArray<RideStatus>> = {
  OPEN: ["CONFIRMED", "IN_PROGRESS", "CANCELLED"],
  CONFIRMED: ["IN_PROGRESS", "CANCELLED"],
  IN_PROGRESS: ["COMPLETED", "CANCELLED"],
  COMPLETED: [],
  CANCELLED: [],
};

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const user = await getCurrentUser();

    const ride = await prisma.ride.findUnique({
      where: { id },
      include: {
        driver: {
          select: {
            id: true,
            fullName: true,
            email: true,
            gender: true,
            rvceVerified: true,
            idVerificationStatus: true,
            vehicleType: true,
            vehicleModel: true,
            vehiclePlate: true,
            avgRating: true,
            totalRatings: true,
            showPhonePrivacy: true,
            phone: true,
            emergencyContactName: true,
            emergencyContactPhone: true,
          },
        },
        requests: {
          include: {
            passenger: {
              select: {
                id: true,
                fullName: true,
                gender: true,
                rvceVerified: true,
                idVerificationStatus: true,
                avgRating: true,
                totalRatings: true,
                showPhonePrivacy: true,
                phone: true,
                emergencyContactName: true,
                emergencyContactPhone: true,
              },
            },
          },
          orderBy: { createdAt: "asc" },
        },
        reviews: {
          include: {
            author: { select: { id: true, fullName: true } },
            target: { select: { id: true, fullName: true } },
          },
          orderBy: { createdAt: "desc" },
        },
        sosEvents: {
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
          orderBy: { createdAt: "desc" },
        },
      },
    });

    if (!ride) {
      return NextResponse.json({ error: "Ride not found." }, { status: 404 });
    }

    const isDriver = user?.id === ride.driverId;
    const isAdmin = user?.role === "ADMIN";
    if (
      ride.womenOnly &&
      !isDriver &&
      !isAdmin &&
      !canAccessWomenOnlyRides(user?.gender)
    ) {
      return NextResponse.json(
        { error: "This ride is restricted to verified female students." },
        { status: 403 }
      );
    }

    const isParticipant =
      isDriver ||
      isAdmin ||
      Boolean(
        user &&
          ride.requests.some(
            (r) =>
              r.passengerId === user.id &&
              (r.status === "ACCEPTED" || r.status === "PENDING")
          )
      );

    const sanitizedRide = {
      ...ride,
      // Only expose live GPS coordinates to ride participants
      liveLat: isParticipant ? ride.liveLat : null,
      liveLng: isParticipant ? ride.liveLng : null,
      liveUpdatedAt: isParticipant ? ride.liveUpdatedAt : null,
      liveUpdatedByName: isParticipant ? ride.liveUpdatedByName : null,
      driver: {
        ...ride.driver,
        phone:
          isDriver || ride.driver.showPhonePrivacy ? ride.driver.phone : null,
        emergencyContactName: isParticipant
          ? ride.driver.emergencyContactName
          : null,
        emergencyContactPhone: isParticipant
          ? ride.driver.emergencyContactPhone
          : null,
      },
      requests: ride.requests
        .filter(
          (req) =>
            isDriver ||
            isAdmin ||
            req.passengerId === user?.id ||
            req.status === "ACCEPTED"
        )
        .map((req) => ({
          ...req,
          passenger: {
            ...req.passenger,
            phone:
              req.passengerId === user?.id || req.passenger.showPhonePrivacy
                ? req.passenger.phone
                : null,
            emergencyContactName: isParticipant
              ? req.passenger.emergencyContactName
              : null,
            emergencyContactPhone: isParticipant
              ? req.passenger.emergencyContactPhone
              : null,
          },
        })),
    };

    return NextResponse.json({ ride: sanitizedRide });
  } catch (error: unknown) {
    console.error("GET /api/rides/[id] error:", error);
    return NextResponse.json(
      { error: "Failed to load ride details." },
      { status: 500 }
    );
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { id } = await context.params;
    const rawBody: unknown = await request.json();
    const parsed = patchRideSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid ride update" },
        { status: 400 }
      );
    }

    const ride = await prisma.ride.findUnique({
      where: { id },
      include: {
        requests: {
          where: { status: { in: ["ACCEPTED", "PENDING"] } },
        },
      },
    });

    if (!ride) {
      return NextResponse.json({ error: "Ride not found." }, { status: 404 });
    }

    const isDriver = ride.driverId === user.id;
    const isAdmin = user.role === "ADMIN";
    const isAcceptedRider = ride.requests.some(
      (r) => r.passengerId === user.id && r.status === "ACCEPTED"
    );

    const { status: nextStatus, liveLat, liveLng } = parsed.data;
    const hasCoords = liveLat !== undefined && liveLng !== undefined;

    // 1. Live GPS coordinate update (either Driver OR Accepted Rider)
    if (hasCoords && nextStatus === undefined) {
      if (!isDriver && !isAcceptedRider && !isAdmin) {
        return NextResponse.json(
          { error: "Only ride participants can share live location." },
          { status: 403 }
        );
      }
      if (ride.status === "COMPLETED" || ride.status === "CANCELLED") {
        return NextResponse.json(
          { error: "Ride is already closed." },
          { status: 400 }
        );
      }

      const updated = await prisma.ride.update({
        where: { id },
        data: {
          liveLat,
          liveLng,
          liveUpdatedAt: new Date(),
          liveUpdatedByName: user.fullName,
        },
        select: {
          id: true,
          status: true,
          liveLat: true,
          liveLng: true,
          liveUpdatedAt: true,
          liveUpdatedByName: true,
        },
      });
      return NextResponse.json({ ride: updated });
    }

    // 2. Status transition:
    // Both Driver AND Accepted Rider can Start (IN_PROGRESS) or Complete (COMPLETED) the ride.
    // Only Driver/Admin can Cancel or Confirm.
    if (!nextStatus) {
      return NextResponse.json({ error: "Missing status" }, { status: 400 });
    }

    const riderAllowedTransition =
      isAcceptedRider &&
      (nextStatus === "IN_PROGRESS" || nextStatus === "COMPLETED");

    if (!isDriver && !isAdmin && !riderAllowedTransition) {
      return NextResponse.json(
        { error: "You do not have permission for this ride status change." },
        { status: 403 }
      );
    }

    if (!ALLOWED_TRANSITIONS[ride.status].includes(nextStatus)) {
      return NextResponse.json(
        {
          error: `Cannot move ride from ${ride.status} to ${nextStatus}.`,
        },
        { status: 400 }
      );
    }

    const updated = await prisma.ride.update({
      where: { id },
      data: {
        status: nextStatus,
        ...(hasCoords
          ? {
              liveLat,
              liveLng,
              liveUpdatedAt: new Date(),
              liveUpdatedByName: user.fullName,
            }
          : {}),
      },
    });

    // Notify all other participants (driver + accepted riders excluding the actor)
    const notifyIds = Array.from(
      new Set([
        ride.driverId,
        ...ride.requests
          .filter((r) => r.status === "ACCEPTED" || nextStatus === "CANCELLED")
          .map((r) => r.passengerId),
      ])
    ).filter((uid) => uid !== user.id);

    if (notifyIds.length > 0) {
      const destShort = ride.destLabel.split(",")[0];
      const titles: Record<RideStatus, string> = {
        OPEN: "Ride Reopened",
        CONFIRMED: "Ride Confirmed",
        IN_PROGRESS: "Ride Started — Live Location Active",
        COMPLETED: "Ride Completed",
        CANCELLED: "Ride Cancelled",
      };
      const bodies: Record<RideStatus, string> = {
        OPEN: `Ride to ${destShort} is open.`,
        CONFIRMED: `Ride to ${destShort} is confirmed.`,
        IN_PROGRESS: `${user.fullName} started the ride to ${destShort}. Live location tracking is now active.`,
        COMPLETED: `${user.fullName} marked the ride to ${destShort} completed.`,
        CANCELLED: `The ride to ${destShort} was cancelled.`,
      };

      await prisma.notification.createMany({
        data: notifyIds.map((uid) => ({
          userId: uid,
          type: `RIDE_${nextStatus}`,
          title: titles[nextStatus],
          body: bodies[nextStatus],
          linkUrl: `/rides/${ride.id}`,
        })),
      });

      void sendPushToUsers(notifyIds, {
        type: "NOTIFICATION",
        title: titles[nextStatus],
        body: bodies[nextStatus],
        url: `/rides/${ride.id}`,
      });
    }

    return NextResponse.json({ ride: updated });
  } catch (error: unknown) {
    console.error("PATCH /api/rides/[id] error:", error);
    return NextResponse.json(
      { error: "Failed to update ride." },
      { status: 500 }
    );
  }
}
