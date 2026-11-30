import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id: sosEventId } = await context.params;

  try {
    const result = await prisma.$transaction(async (tx) => {
      const delivery = await tx.sosAlertDelivery.findUnique({
        where: {
          sosEventId_recipientId: {
            sosEventId,
            recipientId: user.id,
          },
        },
        include: {
          sosEvent: {
            select: {
              id: true,
              userId: true,
              rideId: true,
              status: true,
            },
          },
        },
      });

      if (!delivery) {
        return { error: "SOS alert delivery not found for your account.", status: 404 as const };
      }

      const now = new Date();
      const updatedDelivery =
        delivery.status === "ACKNOWLEDGED"
          ? delivery
          : await tx.sosAlertDelivery.update({
              where: { id: delivery.id },
              data: {
                status: "ACKNOWLEDGED",
                acknowledgedAt: now,
              },
            });

      if (delivery.sosEvent.status === "ACTIVE") {
        await tx.sosEvent.update({
          where: { id: sosEventId },
          data: { status: "ACKNOWLEDGED" },
        });
      }

      if (delivery.status !== "ACKNOWLEDGED") {
        const ackerLabel = user.username
          ? `${user.fullName} (@${user.username})`
          : user.fullName;

        await tx.notification.create({
          data: {
            userId: delivery.sosEvent.userId,
            type: "SOS_ACKNOWLEDGED",
            title: "SOS Alert Acknowledged",
            body: `${ackerLabel} acknowledged your SOS alert and is viewing your live location.`,
            linkUrl: delivery.sosEvent.rideId
              ? `/rides/${delivery.sosEvent.rideId}`
              : "/trips",
          },
        });
      }

      return { delivery: updatedDelivery, status: 200 as const };
    });

    if ("error" in result) {
      return NextResponse.json(
        { error: result.error },
        { status: result.status }
      );
    }

    return NextResponse.json({ delivery: result.delivery });
  } catch (error: unknown) {
    console.error("POST /api/sos/[id]/ack error:", error);
    return NextResponse.json(
      { error: "Failed to acknowledge SOS alert." },
      { status: 500 }
    );
  }
}
