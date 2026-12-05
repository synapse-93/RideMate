import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { sendPushToUsers } from "@/lib/pushServer";

export const dynamic = "force-dynamic";

export async function POST() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const testSosId = `test-sos-${Date.now()}`;
  const senderLabel = user.username
    ? `${user.fullName} (@${user.username})`
    : user.fullName;

  await sendPushToUsers([user.id], {
    type: "SOS_CALL",
    title: `Incoming SOS Call: ${senderLabel}`,
    body: "Test emergency ring — tap Answer & Locate to open live pin.",
    url: "/trips",
    sosEventId: testSosId,
  });

  return NextResponse.json({
    ok: true,
    testAlert: {
      deliveryId: `test-del-${Date.now()}`,
      sosEventId: testSosId,
      status: "SENT",
      createdAt: new Date().toISOString(),
      lat: 12.9237,
      lng: 77.4987,
      accuracyMeters: 15,
      note: "Self-test WhatsApp-style SOS emergency call simulation.",
      isTest: true,
      sender: {
        id: user.id,
        fullName: user.fullName,
        username: user.username,
      },
      ride: null,
    },
  });
}
