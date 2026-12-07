import { describe, expect, it } from "vitest";
import {
  decodeEncodedPolyline,
  downsamplePolyline,
  geoJsonCoordsToLatLng,
} from "../routingServer";
import type { LatLng } from "../geo";

function encodePolyline(points: ReadonlyArray<LatLng>, precision = 6): string {
  const factor = Math.pow(10, precision);
  let lastLat = 0;
  let lastLng = 0;
  let output = "";

  const encodeValue = (v: number): string => {
    let val = v < 0 ? ~(v << 1) : v << 1;
    let chunk = "";
    while (val >= 0x20) {
      chunk += String.fromCharCode((0x20 | (val & 0x1f)) + 63);
      val >>= 5;
    }
    chunk += String.fromCharCode(val + 63);
    return chunk;
  };

  for (const pt of points) {
    const lat = Math.round(pt.lat * factor);
    const lng = Math.round(pt.lng * factor);
    output += encodeValue(lat - lastLat) + encodeValue(lng - lastLng);
    lastLat = lat;
    lastLng = lng;
  }

  return output;
}

describe("routingServer.ts — Valhalla polyline decode & downsampling", () => {
  it("decodes precision-6 Valhalla polylines accurately for Bengaluru coords", () => {
    const sample: LatLng[] = [
      { lat: 12.9352, lng: 77.6245 },
      { lat: 12.9177, lng: 77.6238 },
      { lat: 12.9345, lng: 77.5345 },
    ];
    const encoded = encodePolyline(sample, 6);
    const decoded = decodeEncodedPolyline(encoded, 6);

    expect(decoded).toHaveLength(3);
    expect(decoded[0].lat).toBeCloseTo(12.9352, 5);
    expect(decoded[0].lng).toBeCloseTo(77.6245, 5);
    expect(decoded[2].lat).toBeCloseTo(12.9345, 5);
    expect(decoded[2].lng).toBeCloseTo(77.5345, 5);
  });

  it("downsamples dense polylines while keeping exact start and end points", () => {
    const dense: LatLng[] = Array.from({ length: 500 }, (_, i) => ({
      lat: Number((12.9 + i * 0.0001).toFixed(6)),
      lng: Number((77.5 + i * 0.0001).toFixed(6)),
    }));
    const compact = downsamplePolyline(dense, 120);

    expect(compact).toHaveLength(120);
    expect(compact[0]).toEqual(dense[0]);
    expect(compact[compact.length - 1]).toEqual(dense[dense.length - 1]);
  });

  it("returns original points unchanged when already within maxPoints", () => {
    const small: LatLng[] = [
      { lat: 12.9237, lng: 77.4987 },
      { lat: 12.9345, lng: 77.5345 },
    ];
    expect(downsamplePolyline(small, 220)).toEqual(small);
  });

  it("converts GeoJSON [lng, lat] coordinates to { lat, lng } and filters invalid pairs", () => {
    const raw = [
      [77.6245, 12.9352],
      [77.5345, 12.9345],
      [250, 12.9], // invalid longitude
      ["bad", 12.9],
    ];
    const pts = geoJsonCoordsToLatLng(raw);
    expect(pts).toEqual([
      { lat: 12.9352, lng: 77.6245 },
      { lat: 12.9345, lng: 77.5345 },
    ]);
  });
});
