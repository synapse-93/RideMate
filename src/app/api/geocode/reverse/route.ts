import { NextResponse } from "next/server";
import { z } from "zod";
import { reverseGeocodeCoords } from "@/lib/geocodeServer";

export const dynamic = "force-dynamic";

const reverseQuerySchema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
});

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const parsed = reverseQuerySchema.safeParse({
    lat: searchParams.get("lat"),
    lng: searchParams.get("lng"),
  });

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid lat/lng coordinates" },
      { status: 400 }
    );
  }

  const result = await reverseGeocodeCoords(parsed.data.lat, parsed.data.lng);
  return NextResponse.json(result);
}
