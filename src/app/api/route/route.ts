import { NextResponse } from "next/server";
import { z } from "zod";
import { computeRoadRoutes } from "@/lib/routingServer";

export const dynamic = "force-dynamic";

const routeRequestSchema = z.object({
  origin: z.object({
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
  }),
  dest: z.object({
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
  }),
  vehicleType: z.enum(["CAR", "TWO_WHEELER", "NONE"]).optional(),
});

export async function POST(request: Request) {
  try {
    const rawBody: unknown = await request.json();
    const parsed = routeRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid coordinates" },
        { status: 400 }
      );
    }

    const { origin, dest, vehicleType } = parsed.data;
    const { routes, source, isFallback } = await computeRoadRoutes(
      origin,
      dest,
      vehicleType
    );
    const primary = routes[0];

    return NextResponse.json({
      polyline: primary.polyline,
      distanceKm: primary.distanceKm,
      estimatedDurationMin: primary.estimatedDurationMin,
      routes,
      source,
      isFallback,
    });
  } catch (error: unknown) {
    console.error("Route proxy error:", error);
    return NextResponse.json(
      { error: "Failed to calculate route." },
      { status: 500 }
    );
  }
}
