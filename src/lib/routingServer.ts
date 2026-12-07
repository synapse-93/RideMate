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

export type RoutingSource = "ors" | "osrm" | "valhalla" | "haversine_fallback";

export interface RoadRoutingResult {
  routes: RoadRouteOption[];
  source: RoutingSource;
  isFallback: boolean;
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
 * Converts GeoJSON [lng, lat] coordinate arrays into validated { lat, lng } points.
 */
export function geoJsonCoordsToLatLng(coords: unknown): LatLng[] {
  if (!Array.isArray(coords)) return [];
  const pts: LatLng[] = [];
  for (const pair of coords) {
    if (
      Array.isArray(pair) &&
      pair.length >= 2 &&
      typeof pair[0] === "number" &&
      typeof pair[1] === "number" &&
      Number.isFinite(pair[0]) &&
      Number.isFinite(pair[1]) &&
      pair[1] >= -90 &&
      pair[1] <= 90 &&
      pair[0] >= -180 &&
      pair[0] <= 180
    ) {
      pts.push({
        lat: Number(pair[1].toFixed(6)),
        lng: Number(pair[0].toFixed(6)),
      });
    }
  }
  return pts;
}

/**
 * Downsamples dense road polylines cleanly while preserving first/last points
 * and every major road curve (keeps DB JSON compact and MapLibre fast).
 */
export function downsamplePolyline(
  pts: ReadonlyArray<LatLng>,
  maxPoints = 240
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

interface OrsStep {
  distance?: number;
  name?: string;
}

interface OrsSegment {
  distance?: number;
  duration?: number;
  steps?: OrsStep[];
}

interface OrsFeature {
  geometry?: { coordinates?: unknown };
  properties?: {
    summary?: { distance?: number; duration?: number };
    segments?: OrsSegment[];
  };
}

interface OrsResponse {
  features?: OrsFeature[];
}

function extractOrsRoadLabel(feature: OrsFeature, index: number): string {
  const steps = feature.properties?.segments?.[0]?.steps ?? [];
  let bestName: string | null = null;
  let bestDist = 0;

  for (const step of steps) {
    const dist = typeof step.distance === "number" ? step.distance : 0;
    const name = step.name?.trim();
    if (name && name !== "-" && dist > bestDist) {
      bestDist = dist;
      bestName = name;
    }
  }

  if (index === 0) {
    return bestName ? `Fastest · via ${bestName}` : "Fastest route";
  }
  return bestName ? `Via ${bestName}` : `Alternate ${index + 1}`;
}

async function callOrsDirections(
  origin: LatLng,
  dest: LatLng,
  apiKey: string,
  includeAlternatives: boolean
): Promise<RoadRouteOption[] | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 6000);
  try {
    const body: Record<string, unknown> = {
      // OpenRouteService strictly expects [lng, lat] order
      coordinates: [
        [origin.lng, origin.lat],
        [dest.lng, dest.lat],
      ],
      instructions: true,
    };

    if (includeAlternatives) {
      body.alternative_routes = {
        target_count: 3,
        weight_factor: 1.4,
        share_factor: 0.6,
      };
    }

    const res = await fetch(
      "https://api.openrouteservice.org/v2/directions/driving-car/geojson",
      {
        method: "POST",
        signal: controller.signal,
        headers: {
          Authorization: apiKey,
          "Content-Type": "application/json; charset=utf-8",
          Accept: "application/json, application/geo+json",
        },
        body: JSON.stringify(body),
        cache: "no-store",
      }
    );

    if (!res.ok) return null;
    const data = (await res.json()) as OrsResponse;
    if (!Array.isArray(data.features) || data.features.length === 0) {
      return null;
    }

    const routes: RoadRouteOption[] = [];
    for (const [idx, feature] of data.features.slice(0, 3).entries()) {
      const pts = geoJsonCoordsToLatLng(feature.geometry?.coordinates);
      const summary = feature.properties?.summary;
      if (
        pts.length < 2 ||
        typeof summary?.distance !== "number" ||
        typeof summary?.duration !== "number"
      ) {
        continue;
      }

      routes.push({
        id: `ors-${idx}`,
        label: extractOrsRoadLabel(feature, idx),
        polyline: downsamplePolyline(pts, 240),
        distanceKm: roundKm(Math.max(0.2, summary.distance / 1000)),
        estimatedDurationMin: Math.max(1, Math.round(summary.duration / 60)),
      });
    }

    return routes.length > 0 ? routes : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchOrsRoutes(
  origin: LatLng,
  dest: LatLng
): Promise<RoadRouteOption[] | null> {
  const apiKey = process.env.ORS_API_KEY?.trim();
  if (!apiKey) return null;

  const straightKm = haversineKm(origin, dest);
  const canRequestAlts = straightKm >= 0.4 && straightKm <= 95;

  if (canRequestAlts) {
    const withAlts = await callOrsDirections(origin, dest, apiKey, true);
    if (withAlts && withAlts.length > 0) return withAlts;
  }

  // Retry cleanly without alternative_routes if ORS rejected alternatives
  return callOrsDirections(origin, dest, apiKey, false);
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
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 6000);
  try {
    // Public OSRM strictly expects {lng},{lat};{lng},{lat}
    const url = `https://router.project-osrm.org/route/v1/driving/${origin.lng},${origin.lat};${dest.lng},${dest.lat}?overview=full&geometries=geojson&alternatives=true`;
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { "User-Agent": "RideMate-StudentCarpool/1.0" },
      cache: "no-store",
    });

    if (!res.ok) return null;
    const data = (await res.json()) as OsrmResponse;
    if (data.code !== "Ok" || !Array.isArray(data.routes)) return null;

    const routes: RoadRouteOption[] = [];
    for (const [idx, entry] of data.routes.slice(0, 3).entries()) {
      const pts = geoJsonCoordsToLatLng(entry.geometry?.coordinates);
      if (
        typeof entry.distance !== "number" ||
        typeof entry.duration !== "number" ||
        pts.length < 2
      ) {
        continue;
      }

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
  } finally {
    clearTimeout(timeout);
  }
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

function extractValhallaRoadLabel(trip: ValhallaTrip, index: number): string {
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
    label: extractValhallaRoadLabel(trip, index),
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
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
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
  } finally {
    clearTimeout(timeout);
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
  // 1. Primary: OpenRouteService (when ORS_API_KEY is configured, up to 3 alternatives)
  const ors = await fetchOrsRoutes(origin, dest);
  if (ors && ors.length > 0) {
    return { routes: ors, source: "ors", isFallback: false };
  }

  // 2. Fallback 1: Public OSRM with overview=full, geometries=geojson, alternatives=true
  const osrm = await fetchOsrmRoutes(origin, dest);
  if (osrm && osrm.length > 0) {
    return { routes: osrm, source: "osrm", isFallback: false };
  }

  // 3. Fallback 2: Free FOSSGIS Valhalla (protects against transient OSRM throttling)
  const valhalla = await fetchValhallaRoutes(origin, dest, vehicleType);
  if (valhalla && valhalla.length > 0) {
    return { routes: valhalla, source: "valhalla", isFallback: false };
  }

  // 4. Final offline Haversine fallback (explicitly flagged so UI never fakes a road path)
  const straightKm = haversineKm(origin, dest);
  const roadKm = roundKm(Math.max(0.2, straightKm * 1.22));
  const estimatedDurationMin = estimateDurationMin(roadKm, 24);
  return {
    routes: [
      {
        id: "fallback-0",
        label: "Estimated straight-line route",
        polyline: buildFallbackPolyline(origin, dest),
        distanceKm: roadKm,
        estimatedDurationMin,
      },
    ],
    source: "haversine_fallback",
    isFallback: true,
  };
}
