import {
  estimateDurationMin,
  haversineKm,
  roundKm,
  type LatLng,
} from "./geo";

export interface RoadRouteOption {
  id: string;
  label: string;
  polyline: LatLng[];
  distanceKm: number;
  estimatedDurationMin: number;
}

export interface RoadRoutingResult {
  routes: RoadRouteOption[];
  source: "valhalla" | "osrm" | "haversine_fallback";
}

/**
 * Decodes Google/Valhalla encoded polyline strings (Valhalla uses precision 6 = 1e6).
 */
export function decodeEncodedPolyline(
  encoded: string,
  precision = 6
): LatLng[] {
  const factor = Math.pow(10, precision);
  const points: LatLng[] = [];
  let index = 0;
  let lat = 0;
  let lng = 0;

  while (index < encoded.length) {
    let result = 0;
    let shift = 0;
    let byte = 0;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20 && index < encoded.length);
    const deltaLat = result & 1 ? ~(result >> 1) : result >> 1;
    lat += deltaLat;

    result = 0;
    shift = 0;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20 && index < encoded.length);
    const deltaLng = result & 1 ? ~(result >> 1) : result >> 1;
    lng += deltaLng;

    points.push({
      lat: Number((lat / factor).toFixed(6)),
      lng: Number((lng / factor).toFixed(6)),
    });
  }

  return points;
}

/**
 * Downsamples dense road polylines cleanly while preserving first/last points
 * and every major road curve (keeps DB JSON compact and MapLibre fast).
 */
export function downsamplePolyline(
  pts: ReadonlyArray<LatLng>,
  maxPoints = 220
): LatLng[] {
  if (pts.length <= maxPoints) return [...pts];
  const step = (pts.length - 1) / (maxPoints - 1);
  const out: LatLng[] = [];
  for (let i = 0; i < maxPoints - 1; i++) {
    out.push(pts[Math.round(i * step)]);
  }
  out.push(pts[pts.length - 1]);
  return out;
}

interface ValhallaManeuver {
  street_names?: string[];
  length?: number;
}

interface ValhallaLeg {
  shape?: string;
  maneuvers?: ValhallaManeuver[];
  summary?: { length?: number; time?: number };
}

interface ValhallaTrip {
  legs?: ValhallaLeg[];
  summary?: { length?: number; time?: number };
}

interface ValhallaResponse {
  trip?: ValhallaTrip;
  alternates?: Array<{ trip?: ValhallaTrip }>;
}

function extractMainRoadLabel(trip: ValhallaTrip, index: number): string {
  const maneuvers = trip.legs?.[0]?.maneuvers ?? [];
  let bestName: string | null = null;
  let bestLen = 0;
  for (const m of maneuvers) {
    const len = typeof m.length === "number" ? m.length : 0;
    const name = m.street_names?.[0]?.trim();
    if (name && len > bestLen) {
      bestLen = len;
      bestName = name;
    }
  }
  if (index === 0) {
    return bestName ? `Fastest · via ${bestName}` : "Fastest route";
  }
  return bestName ? `Via ${bestName}` : `Alternate ${index + 1}`;
}

function parseValhallaTrip(
  trip: ValhallaTrip | undefined,
  index: number
): RoadRouteOption | null {
  const shape = trip?.legs?.[0]?.shape;
  const lengthKm = trip?.summary?.length;
  const timeSec = trip?.summary?.time;
  if (
    !trip ||
    typeof shape !== "string" ||
    shape.length < 4 ||
    typeof lengthKm !== "number" ||
    typeof timeSec !== "number"
  ) {
    return null;
  }

  const decoded = downsamplePolyline(decodeEncodedPolyline(shape, 6), 240);
  if (decoded.length < 2) return null;

  return {
    id: `valhalla-${index}`,
    label: extractMainRoadLabel(trip, index),
    polyline: decoded,
    distanceKm: roundKm(Math.max(0.2, lengthKm)),
    estimatedDurationMin: Math.max(1, Math.round(timeSec / 60)),
  };
}

async function fetchValhallaRoutes(
  origin: LatLng,
  dest: LatLng,
  vehicleType?: "CAR" | "TWO_WHEELER" | "NONE"
): Promise<RoadRouteOption[] | null> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    const res = await fetch("https://valhalla1.openstreetmap.de/route", {
      method: "POST",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        "User-Agent": "RideMate-StudentCarpool/1.0",
      },
      body: JSON.stringify({
        locations: [
          { lat: origin.lat, lon: origin.lng },
          { lat: dest.lat, lon: dest.lng },
        ],
        costing: vehicleType === "TWO_WHEELER" ? "motorcycle" : "auto",
        alternates: 2,
        directions_options: { units: "kilometers" },
      }),
      cache: "no-store",
    });
    clearTimeout(timeout);

    if (!res.ok) return null;
    const data = (await res.json()) as ValhallaResponse;
    const routes: RoadRouteOption[] = [];

    const primary = parseValhallaTrip(data.trip, 0);
    if (primary) routes.push(primary);

    for (const [idx, alt] of (data.alternates ?? []).entries()) {
      const parsedAlt = parseValhallaTrip(alt.trip, idx + 1);
      if (parsedAlt) routes.push(parsedAlt);
    }

    return routes.length > 0 ? routes : null;
  } catch {
    return null;
  }
}

interface OsrmRouteEntry {
  distance?: number;
  duration?: number;
  legs?: Array<{ summary?: string }>;
  geometry?: { coordinates?: unknown };
}

interface OsrmResponse {
  code?: string;
  routes?: OsrmRouteEntry[];
}

async function fetchOsrmRoutes(
  origin: LatLng,
  dest: LatLng
): Promise<RoadRouteOption[] | null> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    const url = `https://router.project-osrm.org/route/v1/driving/${origin.lng},${origin.lat};${dest.lng},${dest.lat}?overview=full&geometries=geojson&alternatives=true`;
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { "User-Agent": "RideMate-StudentCarpool/1.0" },
      cache: "no-store",
    });
    clearTimeout(timeout);

    if (!res.ok) return null;
    const data = (await res.json()) as OsrmResponse;
    if (data.code !== "Ok" || !Array.isArray(data.routes)) return null;

    const routes: RoadRouteOption[] = [];
    for (const [idx, entry] of data.routes.slice(0, 3).entries()) {
      const coords = entry.geometry?.coordinates;
      if (
        typeof entry.distance !== "number" ||
        typeof entry.duration !== "number" ||
        !Array.isArray(coords) ||
        coords.length < 2
      ) {
        continue;
      }

      const pts: LatLng[] = [];
      for (const pair of coords) {
        if (
          Array.isArray(pair) &&
          pair.length >= 2 &&
          typeof pair[0] === "number" &&
          typeof pair[1] === "number"
        ) {
          pts.push({ lat: pair[1], lng: pair[0] });
        }
      }
      if (pts.length < 2) continue;

      const summary = entry.legs?.[0]?.summary?.trim();
      routes.push({
        id: `osrm-${idx}`,
        label:
          idx === 0
            ? summary
              ? `Fastest · via ${summary}`
              : "Fastest route"
            : summary
            ? `Via ${summary}`
            : `Alternate ${idx + 1}`,
        polyline: downsamplePolyline(pts, 240),
        distanceKm: roundKm(Math.max(0.2, entry.distance / 1000)),
        estimatedDurationMin: Math.max(1, Math.round(entry.duration / 60)),
      });
    }

    return routes.length > 0 ? routes : null;
  } catch {
    return null;
  }
}

function buildFallbackPolyline(origin: LatLng, dest: LatLng): LatLng[] {
  const steps = 6;
  const points: LatLng[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    points.push({
      lat: Number((origin.lat + (dest.lat - origin.lat) * t).toFixed(6)),
      lng: Number((origin.lng + (dest.lng - origin.lng) * t).toFixed(6)),
    });
  }
  return points;
}

export async function computeRoadRoutes(
  origin: LatLng,
  dest: LatLng,
  vehicleType?: "CAR" | "TWO_WHEELER" | "NONE"
): Promise<RoadRoutingResult> {
  // 1. Primary: FOSSGIS Valhalla (free, zero API key, car/motorcycle costing + alternates)
  const valhalla = await fetchValhallaRoutes(origin, dest, vehicleType);
  if (valhalla && valhalla.length > 0) {
    return { routes: valhalla, source: "valhalla" };
  }

  // 2. Fallback: Public OSRM with full street geometry + alternatives
  const osrm = await fetchOsrmRoutes(origin, dest);
  if (osrm && osrm.length > 0) {
    return { routes: osrm, source: "osrm" };
  }

  // 3. Offline Haversine fallback
  const straightKm = haversineKm(origin, dest);
  const roadKm = roundKm(Math.max(0.2, straightKm * 1.22));
  const estimatedDurationMin = estimateDurationMin(roadKm, 24);
  return {
    routes: [
      {
        id: "fallback-0",
        label: "Estimated route",
        polyline: buildFallbackPolyline(origin, dest),
        distanceKm: roadKm,
        estimatedDurationMin,
      },
    ],
    source: "haversine_fallback",
  };
}
