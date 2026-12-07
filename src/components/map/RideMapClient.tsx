"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import maplibre from "maplibre-gl";
import { useTheme } from "next-themes";

// Serve the unmodified CSP worker from /public so Next.js 16 Turbopack never
// mangles MapLibre's inline .toString() Web Worker bundle.
if (typeof window !== "undefined") {
  maplibre.setWorkerUrl("/maplibre-gl-csp-worker.js");
}

import type { CSSProperties } from "react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Loader2, LocateFixed } from "lucide-react";
import type { LatLng } from "@/lib/geo";
import { hapticImpact } from "@/lib/hapticsClient";
import { refreshLiveLocationNow } from "@/lib/liveLocationStore";
import type { ResolvedLiveLocation } from "@/lib/locationClient";
import { BENGALURU_CENTER } from "@/lib/presets";

export interface RideMapProps {
  origin?: { lat: number; lng: number; label?: string } | null;
  dest?: { lat: number; lng: number; label?: string } | null;
  pickup?: { lat: number; lng: number; label?: string } | null;
  riderPin?: { lat: number; lng: number; label?: string } | null;
  gpsDot?: { lat: number; lng: number; label?: string } | null;
  livePosition?: { lat: number; lng: number; label?: string; isDemo?: boolean } | null;
  polyline?: ReadonlyArray<LatLng>;
  alternatePolylines?: ReadonlyArray<ReadonlyArray<LatLng>>;
  onMapClick?: (coords: LatLng) => void;
  onGpsLocate?: (loc: ResolvedLiveLocation) => void;
  showGpsFab?: boolean;
  bottomPaddingPx?: number;
  topPaddingPx?: number;
  heightClassName?: string;
  frameClassName?: string;
}

const LIGHT_STYLE_URL = "https://tiles.openfreemap.org/styles/liberty";
const DARK_STYLE_URL = "https://tiles.openfreemap.org/styles/dark";
const ALT_ROUTE_SOURCE_ID = "ridemate-alt-routes-source";
const ALT_ROUTE_LAYER_ID = "ridemate-alt-routes-line";
const ROUTE_SOURCE_ID = "ridemate-route-source";
const ROUTE_CASING_LAYER_ID = "ridemate-route-casing";
const ROUTE_LINE_LAYER_ID = "ridemate-route-line";

const OSM_RASTER_FALLBACK_STYLE: maplibre.StyleSpecification = {
  version: 8,
  sources: {
    osm: {
      type: "raster",
      tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
      tileSize: 256,
      attribution: "© OpenStreetMap contributors",
    },
  },
  layers: [
    {
      id: "osm-tiles",
      type: "raster",
      source: "osm",
      minzoom: 0,
      maxzoom: 19,
      paint: {
        "raster-saturation": -1,
        "raster-contrast": -0.08,
        "raster-brightness-min": 0.15,
      },
    },
  ],
};

function buildPinElement(
  kind: "origin" | "dest" | "pickup" | "rider" | "live" | "gps",
  isDark: boolean
): HTMLDivElement {
  const el = document.createElement("div");
  el.style.pointerEvents = "auto";
  el.style.cursor = "pointer";

  const ink = isDark ? "#FFFFFF" : "#000000";
  const surface = isDark ? "#1C1C1E" : "#FFFFFF";

  if (kind === "origin") {
    el.innerHTML = `<div style="display:flex;align-items:center;justify-content:center;width:16px;height:16px;border-radius:9999px;background:${ink};border:2px solid ${surface};box-shadow:0 2px 8px rgba(0,0,0,0.22);"><div style="width:5px;height:5px;border-radius:9999px;background:${surface};"></div></div>`;
    return el;
  }

  // Confirmed driver-set pickup point
  if (kind === "pickup") {
    el.innerHTML = `<div style="display:flex;align-items:center;justify-content:center;padding:2px 7px;border-radius:9999px;background:#34C759;color:#000000;font-weight:800;font-size:10px;border:2px solid ${surface};box-shadow:0 3px 10px rgba(0,0,0,0.24);">PICKUP</div>`;
    return el;
  }

  // Requesting rider live position pin
  if (kind === "rider") {
    el.innerHTML = `<div style="display:flex;align-items:center;justify-content:center;padding:2px 7px;border-radius:9999px;background:#007AFF;color:#FFFFFF;font-weight:800;font-size:10px;border:2px solid ${surface};box-shadow:0 3px 10px rgba(0,0,0,0.24);">RIDER</div>`;
    return el;
  }

  // Drop Square: Solid Black square (rx 2px)
  if (kind === "dest") {
    el.innerHTML = `<div style="width:14px;height:14px;border-radius:2px;background:${ink};border:2px solid ${surface};box-shadow:0 2px 8px rgba(0,0,0,0.24);"></div>`;
    return el;
  }

  // Live GPS Blue Dot (iOS Blue #007AFF + pulsing #E5F1FF accuracy ring)
  if (kind === "gps") {
    el.innerHTML = `<div style="position:relative;display:flex;align-items:center;justify-content:center;width:44px;height:44px;"><span class="gps-pulse" style="width:44px;height:44px;border-radius:9999px;background:${
      isDark ? "rgba(10,132,255,0.26)" : "#E5F1FF"
    };display:block;"></span><span style="position:absolute;width:16px;height:16px;border-radius:9999px;background:${
      isDark ? "#0A84FF" : "#007AFF"
    };border:2.5px solid ${surface};box-shadow:0 2px 6px rgba(0,0,0,0.22);"></span></div>`;
    return el;
  }

  // Live Driver Car Marker: Solid Black circle with crisp white car icon
  el.innerHTML = `<div style="display:flex;align-items:center;justify-content:center;width:36px;height:36px;border-radius:9999px;background:${ink};color:${surface};border:2px solid ${surface};box-shadow:0 3px 10px rgba(0,0,0,0.25);"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2"/><circle cx="7" cy="17" r="2"/><path d="M9 17h6"/><circle cx="17" cy="17" r="2"/></svg></div>`;
  return el;
}

function buildRouteFeature(
  polyline: ReadonlyArray<LatLng>
): GeoJSON.Feature<GeoJSON.LineString> {
  return {
    type: "Feature",
    properties: {},
    geometry: {
      type: "LineString",
      coordinates: polyline.map((p) => [p.lng, p.lat]),
    },
  };
}

function applyRouteLayer(
  map: maplibre.Map,
  polyline: ReadonlyArray<LatLng>,
  alternatePolylines: ReadonlyArray<ReadonlyArray<LatLng>>,
  isDark: boolean,
  force = false
): void {
  if (!force && !map.isStyleLoaded()) return;
  if (!map.getStyle()) return;

  try {
    const hasRoute = polyline.length >= 2;
    const feature: GeoJSON.FeatureCollection<GeoJSON.LineString> = {
      type: "FeatureCollection",
      features: hasRoute ? [buildRouteFeature(polyline)] : [],
    };
    const altCollection: GeoJSON.FeatureCollection<GeoJSON.LineString> = {
      type: "FeatureCollection",
      features: alternatePolylines
        .filter((pts) => pts.length >= 2)
        .map((pts) => buildRouteFeature(pts)),
    };

    const altColor = isDark ? "#71717A" : "#9CA3AF";
    const lineColor = isDark ? "#FFFFFF" : "#000000";
    const casingColor = isDark ? "#000000" : "#FFFFFF";

    const existingAlt = map.getSource(ALT_ROUTE_SOURCE_ID) as
      | maplibre.GeoJSONSource
      | undefined;

    if (existingAlt) {
      existingAlt.setData(altCollection);
      if (map.getLayer(ALT_ROUTE_LAYER_ID)) {
        map.setPaintProperty(ALT_ROUTE_LAYER_ID, "line-color", altColor);
      }
    } else {
      map.addSource(ALT_ROUTE_SOURCE_ID, {
        type: "geojson",
        data: altCollection,
      });

      map.addLayer({
        id: ALT_ROUTE_LAYER_ID,
        type: "line",
        source: ALT_ROUTE_SOURCE_ID,
        layout: {
          "line-join": "round",
          "line-cap": "round",
        },
        paint: {
          "line-color": altColor,
          "line-width": 4.5,
          "line-opacity": 0.55,
        },
      });
    }

    const existing = map.getSource(ROUTE_SOURCE_ID) as
      | maplibre.GeoJSONSource
      | undefined;

    if (existing) {
      existing.setData(feature);
      if (map.getLayer(ROUTE_CASING_LAYER_ID)) {
        map.setPaintProperty(ROUTE_CASING_LAYER_ID, "line-color", casingColor);
      }
      if (map.getLayer(ROUTE_LINE_LAYER_ID)) {
        map.setPaintProperty(ROUTE_LINE_LAYER_ID, "line-color", lineColor);
      }
      return;
    }

    map.addSource(ROUTE_SOURCE_ID, {
      type: "geojson",
      data: feature,
    });

    map.addLayer({
      id: ROUTE_CASING_LAYER_ID,
      type: "line",
      source: ROUTE_SOURCE_ID,
      layout: {
        "line-join": "round",
        "line-cap": "round",
      },
      paint: {
        "line-color": casingColor,
        "line-width": 7,
        "line-opacity": 0.92,
      },
    });

    map.addLayer({
      id: ROUTE_LINE_LAYER_ID,
      type: "line",
      source: ROUTE_SOURCE_ID,
      layout: {
        "line-join": "round",
        "line-cap": "round",
      },
      paint: {
        "line-color": lineColor,
        "line-width": 4,
        "line-opacity": 1,
      },
    });
  } catch {
    // Style still initializing; next style.load / load event will attach layer
  }
}

const EMPTY_POLYLINE: ReadonlyArray<LatLng> = [];
const EMPTY_ALTERNATES: ReadonlyArray<ReadonlyArray<LatLng>> = [];

export default function RideMapClient({
  origin,
  dest,
  pickup,
  riderPin,
  gpsDot,
  livePosition,
  polyline = EMPTY_POLYLINE,
  alternatePolylines = EMPTY_ALTERNATES,
  onMapClick,
  onGpsLocate,
  showGpsFab = true,
  bottomPaddingPx = 48,
  topPaddingPx = 64,
  heightClassName = "h-72",
  frameClassName = "rounded-[16px] border border-[var(--border-subtle)]",
}: RideMapProps) {
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === "dark";

  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibre.Map | null>(null);
  const markersRef = useRef<maplibre.Marker[]>([]);
  const gpsMarkerRef = useRef<maplibre.Marker | null>(null);
  const onMapClickRef = useRef(onMapClick);
  const polylineRef = useRef(polyline);
  const alternatePolylinesRef = useRef(alternatePolylines);
  const isDarkRef = useRef(isDark);
  const appliedStyleRef = useRef<string | null>(null);
  const usedRasterFallbackRef = useRef(false);

  const [webglFailed, setWebglFailed] = useState(false);
  const [locating, setLocating] = useState(false);
  const [gpsStatus, setGpsStatus] = useState<string | null>(null);

  useEffect(() => {
    onMapClickRef.current = onMapClick;
  }, [onMapClick]);

  useEffect(() => {
    polylineRef.current = polyline;
    alternatePolylinesRef.current = alternatePolylines;
    isDarkRef.current = isDark;
  }, [polyline, alternatePolylines, isDark]);

  const initialCenter = useMemo<[number, number]>(
    () =>
      gpsDot
        ? [gpsDot.lng, gpsDot.lat]
        : origin
        ? [origin.lng, origin.lat]
        : [BENGALURU_CENTER.lng, BENGALURU_CENTER.lat],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  // Initialize MapLibre GL v5 with OpenFreeMap Positron monochrome style
  useEffect(() => {
    const container = containerRef.current;
    if (!container || mapRef.current) return;

    const styleUrl = isDarkRef.current ? DARK_STYLE_URL : LIGHT_STYLE_URL;
    appliedStyleRef.current = styleUrl;
    usedRasterFallbackRef.current = false;

    let map: maplibre.Map;
    try {
      map = new maplibre.Map({
        container,
        style: styleUrl,
        center: initialCenter,
        zoom: 12.6,
        attributionControl: false,
        dragRotate: false,
        pitchWithRotate: false,
        touchPitch: false,
      });
    } catch {
      queueMicrotask(() => setWebglFailed(true));
      return;
    }

    map.addControl(
      new maplibre.AttributionControl({ compact: true }),
      "bottom-left"
    );

    map.on("style.load", () => {
      applyRouteLayer(
        map,
        polylineRef.current,
        alternatePolylinesRef.current,
        isDarkRef.current,
        true
      );
    });

    map.on("load", () => {
      applyRouteLayer(
        map,
        polylineRef.current,
        alternatePolylinesRef.current,
        isDarkRef.current,
        true
      );
    });

    map.on("error", () => {
      if (!usedRasterFallbackRef.current && !map.isStyleLoaded()) {
        usedRasterFallbackRef.current = true;
        map.setStyle(OSM_RASTER_FALLBACK_STYLE);
      }
    });

    map.on("click", (e) => {
      const cb = onMapClickRef.current;
      if (cb) {
        cb({
          lat: Number(e.lngLat.lat.toFixed(6)),
          lng: Number(e.lngLat.lng.toFixed(6)),
        });
      }
    });

    mapRef.current = map;

    const ro = new ResizeObserver(() => {
      map.resize();
    });
    ro.observe(container);

    return () => {
      ro.disconnect();
      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];
      gpsMarkerRef.current?.remove();
      gpsMarkerRef.current = null;
      map.remove();
      mapRef.current = null;
      appliedStyleRef.current = null;
    };
  }, [initialCenter]);

  // Swap OpenFreeMap vector style when theme toggles
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const targetStyle = isDark ? DARK_STYLE_URL : LIGHT_STYLE_URL;
    if (appliedStyleRef.current === targetStyle) return;
    appliedStyleRef.current = targetStyle;
    usedRasterFallbackRef.current = false;
    map.setStyle(targetStyle);
  }, [isDark]);

  // Update route GeoJSON layer
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    applyRouteLayer(map, polyline, alternatePolylines, isDark, true);
  }, [polyline, alternatePolylines, isDark]);

  // Sync markers
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    markersRef.current.forEach((m) => m.remove());
    markersRef.current = [];

    const addMarker = (
      lat: number,
      lng: number,
      kind: "origin" | "dest" | "pickup" | "rider" | "live" | "gps",
      popupHtml: string
    ) => {
      const el = buildPinElement(kind, isDark);
      const marker = new maplibre.Marker({ element: el, anchor: "center" })
        .setLngLat([lng, lat])
        .setPopup(
          new maplibre.Popup({ offset: 14, closeButton: false }).setHTML(
            `<div style="font-size:12px;font-weight:600;padding:2px 4px;">${popupHtml}</div>`
          )
        )
        .addTo(map);
      markersRef.current.push(marker);
    };

    if (gpsDot) {
      addMarker(
        gpsDot.lat,
        gpsDot.lng,
        "gps",
        (gpsDot.label ?? "Your live location").replace(/</g, "&lt;")
      );
    }
    if (origin) {
      addMarker(
        origin.lat,
        origin.lng,
        "origin",
        `Start: ${(origin.label ?? "Origin").replace(/</g, "&lt;")}`
      );
    }
    if (dest) {
      addMarker(
        dest.lat,
        dest.lng,
        "dest",
        `Drop-off: ${(dest.label ?? "Destination").replace(/</g, "&lt;")}`
      );
    }
    if (riderPin) {
      addMarker(
        riderPin.lat,
        riderPin.lng,
        "rider",
        `Rider location: ${(riderPin.label ?? "Rider").replace(/</g, "&lt;")}`
      );
    }
    if (pickup) {
      addMarker(
        pickup.lat,
        pickup.lng,
        "pickup",
        `Pickup point: ${(pickup.label ?? "Meeting point").replace(/</g, "&lt;")}`
      );
    }
    if (livePosition) {
      addMarker(
        livePosition.lat,
        livePosition.lng,
        "live",
        `${livePosition.isDemo ? "Demo Simulation" : "Live Location"}: ${(livePosition.label ?? "On route").replace(/</g, "&lt;")}`
      );
    }
  }, [origin, dest, pickup, riderPin, gpsDot, livePosition, isDark]);

  // Bottom-sheet-aware fitBounds framing
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const pts: LatLng[] = [];
    if (gpsDot) pts.push({ lat: gpsDot.lat, lng: gpsDot.lng });
    if (origin) pts.push({ lat: origin.lat, lng: origin.lng });
    if (dest) pts.push({ lat: dest.lat, lng: dest.lng });
    if (riderPin) pts.push({ lat: riderPin.lat, lng: riderPin.lng });
    if (pickup) pts.push({ lat: pickup.lat, lng: pickup.lng });
    if (livePosition)
      pts.push({ lat: livePosition.lat, lng: livePosition.lng });
    if (polyline.length >= 2) {
      pts.push(
        polyline[0],
        polyline[Math.floor(polyline.length * 0.25)],
        polyline[Math.floor(polyline.length * 0.5)],
        polyline[Math.floor(polyline.length * 0.75)],
        polyline[polyline.length - 1]
      );
    }

    if (pts.length === 0) return;

    const padBottom = Math.max(24, bottomPaddingPx);
    const padTop = Math.max(24, topPaddingPx);

    if (pts.length === 1) {
      map.easeTo({
        center: [pts[0].lng, pts[0].lat],
        zoom: 13.8,
        padding: { top: padTop, bottom: padBottom, left: 28, right: 28 },
        duration: 450,
      });
      return;
    }

    const bounds = new maplibre.LngLatBounds();
    for (const p of pts) {
      bounds.extend([p.lng, p.lat]);
    }
    map.fitBounds(bounds, {
      padding: { top: padTop, bottom: padBottom, left: 40, right: 40 },
      maxZoom: 15,
      duration: 500,
    });
  }, [
    origin,
    dest,
    pickup,
    riderPin,
    gpsDot,
    livePosition,
    polyline,
    bottomPaddingPx,
    topPaddingPx,
  ]);

  async function handleRecenterGps(): Promise<void> {
    if (locating) return;
    setLocating(true);
    setGpsStatus(null);
    void hapticImpact("light");

    try {
      const resolved = await refreshLiveLocationNow();
      if (!resolved) {
        setGpsStatus("Allow Location in settings");
        setTimeout(() => setGpsStatus(null), 3000);
        return;
      }

      const map = mapRef.current;
      if (map) {
        gpsMarkerRef.current?.remove();
        gpsMarkerRef.current = new maplibre.Marker({
          element: buildPinElement("gps", isDark),
          anchor: "center",
        })
          .setLngLat([resolved.lng, resolved.lat])
          .addTo(map);

        map.flyTo({
          center: [resolved.lng, resolved.lat],
          zoom: 14.8,
          padding: {
            top: Math.max(24, topPaddingPx),
            bottom: Math.max(24, bottomPaddingPx),
            left: 28,
            right: 28,
          },
          duration: 600,
        });
      }

      onGpsLocate?.({
        lat: resolved.lat,
        lng: resolved.lng,
        label: resolved.label,
        accuracyMeters: resolved.accuracyMeters,
        source: "nominatim",
      });
    } finally {
      setLocating(false);
    }
  }

  const attribStyle: CSSProperties & { "--map-attrib-bottom": string } = {
    "--map-attrib-bottom": `calc(${Math.max(16, bottomPaddingPx + 14)}px + env(safe-area-inset-bottom, 0px))`,
  };

  return (
    <div
      style={attribStyle}
      className={`relative w-full overflow-hidden bg-[var(--bg-surface)] ${frameClassName} ${heightClassName}`}
    >
      {webglFailed ? (
        <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 bg-[var(--bg-subtle)] p-6 text-center">
          <p className="text-xs font-bold text-[var(--text-ink)]">
            Bengaluru Map
          </p>
          <p className="text-[11px] text-[var(--text-muted)]">
            {origin?.label ? origin.label : "Mysore Road · RVCE"}
            {dest?.label ? ` → ${dest.label}` : ""}
          </p>
        </div>
      ) : (
        <div ref={containerRef} className="h-full w-full" />
      )}

      {/* Floating Recenter-to-GPS Crosshair Button above Sheet */}
      {showGpsFab && !webglFailed && (
        <div
          className="pointer-events-none absolute right-5 z-20 flex items-center gap-2"
          style={{
            bottom: `calc(${Math.max(16, bottomPaddingPx + 14)}px + env(safe-area-inset-bottom, 0px))`,
          }}
        >
          {gpsStatus && (
            <span className="pointer-events-auto rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-[11px] font-semibold text-[var(--text-ink)] shadow-sm">
              {gpsStatus}
            </span>
          )}
          <button
            type="button"
            onClick={() => void handleRecenterGps()}
            disabled={locating}
            aria-label="Recenter map to current location"
            className="btn-press pointer-events-auto inline-flex h-11 w-11 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-ink)] shadow-sm hover:bg-[var(--bg-subtle)] disabled:opacity-70"
          >
            {locating ? (
              <Loader2 className="h-5 w-5 animate-spin text-[var(--primary)]" />
            ) : (
              <LocateFixed className="h-5 w-5 text-[var(--text-ink)]" />
            )}
          </button>
        </div>
      )}
    </div>
  );
}
