---
name: map-ux-hygiene
description: Deliver sharp high-DPI maps, clean route geometry, and 1-tap live GPS pickup UX with zero paid APIs.
---
# Map UX Hygiene
- Zero paid map APIs. Upgrade away from blurry 1x default OSM tiles to crisp high-DPI/vector tiles (MapLibre GL + OpenFreeMap preferred, or CARTO Voyager/Dark `@2x` tiles if staying on Leaflet).
- Hide `+`/`-` zoom controls (`zoomControl: false`); rely on pinch-to-zoom plus a single floating recenter-to-GPS FAB.
- Use clean pin grammar (pickup dot, drop square, Signal Orange route line) and apply bottom-sheet-aware `fitBounds` padding so routes stay centered above the sheet.
- Put "Use my current location" pinned at the top of pickup pickers, backed by live GPS + Nominatim reverse geocoding (`/api/geocode/reverse`).
