import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ alerts: [] });
  }

  const thirtyMinutesAgo = new Date(Date.now() - 30 * 60 * 1000);

  const deliveries = await prisma.sosAlertDelivery.findMany({
    where: {
      recipientId: user.id,
      status: "SENT",
      createdAt: { gte: thirtyMinutesAgo },
      sosEvent: {
        status: { not: "RESOLVED" },
        resolved: false,
      },
    },
    include: {
      sosEvent: {
        include: {
          user: {
            select: {
              id: true,
              fullName: true,
              username: true,
              phone: true,
              showPhonePrivacy: true,
            },
          },
          ride: {
            select: {
              id: true,
              originLabel: true,
              destLabel: true,
              driver: {
                select: {
                  fullName: true,
                  vehicleType: true,
                  vehicleModel: true,
                  vehiclePlate: true,
                },
              },
            },
          },
        },
      },
    },
    orderBy: { createdAt: "desc" },
    take: 5,
  });

  const alerts = deliveries.map((d) => ({
    deliveryId: d.id,
    sosEventId: d.sosEventId,
    status: d.status,
    createdAt: d.sosEvent.createdAt.toISOString(),
    lat: d.sosEvent.lat,
    lng: d.sosEvent.lng,
    accuracyMeters: d.sosEvent.accuracyMeters,
    note: d.sosEvent.note,
    sender: {
      id: d.sosEvent.user.id,
      fullName: d.sosEvent.user.fullName,
      username: d.sosEvent.user.username,
    },
    ride: d.sosEvent.ride
      ? {
          id: d.sosEvent.ride.id,
          originLabel: d.sosEvent.ride.originLabel,
          destLabel: d.sosEvent.ride.destLabel,
          driverName: d.sosEvent.ride.driver.fullName,
          vehicleType: d.sosEvent.ride.driver.vehicleType,
          vehicleModel: d.sosEvent.ride.driver.vehicleModel,
          vehiclePlate: d.sosEvent.ride.driver.vehiclePlate,
        }
      : null,
  }));

  return NextResponse.json({ alerts });
}
