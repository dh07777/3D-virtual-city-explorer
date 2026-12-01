# Nexus City – Virtual City Explorer

React + Three.js + GSAP smart-city explorer (procedural geometry, no external assets).

## Run
    npm install
    npm run dev        # opens http://localhost:5173
    npm run build      # production build in /dist

Requires Node.js 18+.

## Controls
- Drag: rotate · Scroll / pinch: zoom · Right-drag: pan · WASD: move
- Click a building: details panel + camera fly-in
- Left list: jump between districts · Minimap: click to travel
- Toolbar: zoom, orbit, reset, day/night

## Structure
- src/city/CityEngine.js – Three.js scene, lighting, cars, picking, camera
- src/App.jsx – UI shell · src/components – InfoPanel, Minimap
- src/data/locations.js – district definitions

## Features
- Procedural city: roads, blocks, buildings with lit windows, parks, ponds, water, glass dome
- 90 animated vehicles (cars, vans, buses), 28 drones, elevated maglev train
- Day/night with GSAP transitions, optional automatic cycle, stars, rain
- Bloom glow (high quality), shadows, fog, instanced rendering, Low/Medium/High quality
- Building picking, hover labels, search, detail panel, district navigation, street view
- Minimap with live cars and camera cone; telemetry panel with real FPS
