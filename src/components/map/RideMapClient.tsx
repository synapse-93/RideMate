"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import maplibre from "maplibre-gl";
import { useTheme } from "next-themes";

// Serve the unmodified CSP worker from /public so Next.js 16 Turbopack never
// mangles MapLibre's inline .toString() Web Worker bundle.
if (typeof window !== "undefined") {
  maplibre.setWorkerUrl("/maplibre-gl-csp-worker.js");
}
import { useEffect, useMemo, useRef, useState } from "react";
import { Loader2, LocateFixed } from "lucide-react";
import type { LatLng } from "@/lib/geo";
import { hapticImpact } from "@/lib/hapticsClient";
import {
  getCurrentLocationWithLabel,
  type ResolvedLiveLocation,
} from "@/lib/locationClient";
import { BENGALURU_CENTER } from "@/lib/presets";

export interface RideMapProps {
  origin?: { lat: number; lng: number; label?: string } | null;
  dest?: { lat: number; lng: number; label?: string } | null;
  pickup?: { lat: number; lng: number; label?: string } | null;
  livePosition?: { lat: number; lng: number; label?: string } | null;
  polyline?: ReadonlyArray<LatLng>;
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
    },
  ],
};

function buildPinElement(
  kind: "origin" | "dest" | "pickup" | "live" | "gps"
): HTMLDivElement {
  const el = document.createElement("div");
  el.style.pointerEvents = "auto";
  el.style.cursor = "pointer";

  if (kind === "origin") {
    el.innerHTML = `<div style="width:18px;height:18px;border-radius:9999px;background:#10B981;border:3px solid #ffffff;box-shadow:0 3px 10px rgba(11,18,32,0.34),0 0 0 5px rgba(16,185,129,0.24);"></div>`;
    return el;
  }

  if (kind === "dest") {
    el.innerHTML = `<div style="display:flex;align-items:center;justify-content:center;width:18px;height:18px;border-radius:4px;background:#0B1220;border:2.5px solid #ffffff;box-shadow:0 3px 10px rgba(11,18,32,0.38);"><div style="width:5px;height:5px;border-radius:1px;background:#3B82F6;"></div></div>`;
    return el;
  }

  if (kind === "pickup") {
    el.innerHTML = `<div style="width:18px;height:18px;border-radius:9999px;background:#2563EB;border:3px solid #ffffff;box-shadow:0 3px 10px rgba(37,99,235,0.35),0 0 0 5px rgba(37,99,235,0.22);"></div>`;
    return el;
  }

  if (kind === "gps") {
    el.innerHTML = `<div style="width:16px;height:16px;border-radius:9999px;background:#2563EB;border:3px solid #ffffff;box-shadow:0 0 0 8px rgba(37,99,235,0.24),0 2px 8px rgba(11,18,32,0.3);"></div>`;
    return el;
  }

  el.innerHTML = `<div style="display:flex;align-items:center;justify-content:center;padding:3px 9px;border-radius:9999px;background:#2563EB;color:#ffffff;font-weight:800;font-size:10px;letter-spacing:0.06em;border:2.5px solid #ffffff;box-shadow:0 0 0 7px rgba(37,99,235,0.26),0 4px 12px rgba(11,18,32,0.34);">LIVE</div>`;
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

    const existing = map.getSource(ROUTE_SOURCE_ID) as
      | maplibre.GeoJSONSource
      | undefined;

    if (existing) {
      existing.setData(feature);
      if (map.getLayer(ROUTE_CASING_LAYER_ID)) {
        map.setPaintProperty(
          ROUTE_CASING_LAYER_ID,
          "line-color",
          isDark ? "#0B1220" : "#FFFFFF"
        );
      }
      if (map.getLayer(ROUTE_LINE_LAYER_ID)) {
        map.setPaintProperty(
          ROUTE_LINE_LAYER_ID,
          "line-color",
          isDark ? "#3B82F6" : "#2563EB"
        );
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
        "line-color": isDark ? "#0B1220" : "#FFFFFF",
        "line-width": 8,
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
        "line-color": isDark ? "#3B82F6" : "#2563EB",
        "line-width": 4.5,
        "line-opacity": 0.98,
      },
    });
  } catch {
    // Style still initializing; next style.load / load event will attach layer
  }
}

export default function RideMapClient({
  origin,
  dest,
  pickup,
  livePosition,
  polyline = [],
  onMapClick,
  onGpsLocate,
  showGpsFab = true,
  bottomPaddingPx = 48,
  topPaddingPx = 56,
  heightClassName = "h-72",
  frameClassName = "rounded-2xl border border-[var(--border-subtle)]",
}: RideMapProps) {
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === "dark";

  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibre.Map | null>(null);
  const markersRef = useRef<maplibre.Marker[]>([]);
  const gpsMarkerRef = useRef<maplibre.Marker | null>(null);
  const onMapClickRef = useRef(onMapClick);
  const polylineRef = useRef(polyline);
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
    isDarkRef.current = isDark;
  }, [polyline, isDark]);

  const initialCenter = useMemo<[number, number]>(
    () =>
      origin
        ? [origin.lng, origin.lat]
        : [BENGALURU_CENTER.lng, BENGALURU_CENTER.lat],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  // Initialize MapLibre GL v5 (self-contained worker, zero external worker 404s)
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
        zoom: 12.2,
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
      "top-left"
    );

    map.on("style.load", () => {
      applyRouteLayer(map, polylineRef.current, isDarkRef.current, true);
    });

    map.on("load", () => {
      applyRouteLayer(map, polylineRef.current, isDarkRef.current, true);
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

  // Swap OpenFreeMap vector style cleanly when theme toggles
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
    applyRouteLayer(map, polyline, isDark, true);
  }, [polyline, isDark]);

  // Sync markers
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    markersRef.current.forEach((m) => m.remove());
    markersRef.current = [];

    const addMarker = (
      lat: number,
      lng: number,
      kind: "origin" | "dest" | "pickup" | "live",
      popupHtml: string
    ) => {
      const el = buildPinElement(kind);
      const marker = new maplibre.Marker({ element: el, anchor: "center" })
        .setLngLat([lng, lat])
        .setPopup(
          new maplibre.Popup({ offset: 14, closeButton: false }).setHTML(
            `<div style="font-size:12px;font-weight:600;color:#0B1220;padding:2px 4px;">${popupHtml}</div>`
          )
        )
        .addTo(map);
      markersRef.current.push(marker);
    };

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
    if (pickup) {
      addMarker(
        pickup.lat,
        pickup.lng,
        "pickup",
        `Your pickup: ${(pickup.label ?? "Pickup point").replace(/</g, "&lt;")}`
      );
    }
    if (livePosition) {
      addMarker(
        livePosition.lat,
        livePosition.lng,
        "live",
        `Live Vehicle (Demo Simulation): ${(livePosition.label ?? "On route").replace(/</g, "&lt;")}`
      );
    }
  }, [origin, dest, pickup, livePosition]);

  // Bottom-sheet-aware fitBounds framing
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const pts: LatLng[] = [];
    if (origin) pts.push({ lat: origin.lat, lng: origin.lng });
    if (dest) pts.push({ lat: dest.lat, lng: dest.lng });
    if (pickup) pts.push({ lat: pickup.lat, lng: pickup.lng });
    if (livePosition)
      pts.push({ lat: livePosition.lat, lng: livePosition.lng });
    if (polyline.length >= 2) {
      pts.push(
        polyline[0],
        polyline[Math.floor(polyline.length / 2)],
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
      const resolved = await getCurrentLocationWithLabel({ timeoutMs: 6500 });
      if (!resolved) {
        setGpsStatus("Allow Location in phone settings");
        setTimeout(() => setGpsStatus(null), 3000);
        return;
      }

      const map = mapRef.current;
      if (map) {
        gpsMarkerRef.current?.remove();
        gpsMarkerRef.current = new maplibre.Marker({
          element: buildPinElement("gps"),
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
          duration: 650,
        });
      }

      onGpsLocate?.(resolved);
    } finally {
      setLocating(false);
    }
  }

  return (
    <div
      className={`relative w-full overflow-hidden bg-[var(--bg-subtle)] ${frameClassName} ${heightClassName}`}
    >
      {webglFailed ? (
        <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 bg-[var(--bg-subtle)] p-6 text-center">
          <p className="text-xs font-bold text-[var(--text-ink)]">
            Bengaluru Map
          </p>
          <p className="text-[11px] text-[var(--text-muted)]">
            {origin?.label ? origin.label : "Bengaluru"}
            {dest?.label ? ` → ${dest.label}` : ""}
          </p>
        </div>
      ) : (
        <div ref={containerRef} className="h-full w-full" />
      )}

      {/* Floating Recenter-to-GPS FAB */}
      {showGpsFab && !webglFailed && (
        <div
          className="pointer-events-none absolute right-3 z-20 flex items-center gap-2"
          style={{ bottom: `${Math.max(16, bottomPaddingPx + 12)}px` }}
        >
          {gpsStatus && (
            <span className="pointer-events-auto rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 px-3 py-1.5 text-[11px] font-semibold text-[var(--text-ink)] shadow-md backdrop-blur-md">
              {gpsStatus}
            </span>
          )}
          <button
            type="button"
            onClick={() => void handleRecenterGps()}
            disabled={locating}
            aria-label="Center map on my location"
            className="btn-press pointer-events-auto flex h-11 w-11 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 text-[var(--text-ink)] shadow-[0_6px_18px_-6px_rgba(11,18,32,0.34)] backdrop-blur-md disabled:opacity-70"
          >
            {locating ? (
              <Loader2 className="h-4 w-4 animate-spin text-[var(--accent-signal)]" />
            ) : (
              <LocateFixed className="h-4 w-4 text-[var(--text-ink)]" />
            )}
          </button>
        </div>
      )}
    </div>
  );
}
