// Districts / navigable locations. `center` is [x, z] in world units.
export const LOCATIONS = [
  { id: 'downtown', name: 'Nexus Downtown', tag: 'Commerce & Finance', center: [0, 0], color: '#00e5ff', cam: [90, 70, 100],
    desc: 'The glass-and-light core of the city, anchored by the 150 m Nexus Tower.' },
  { id: 'tech', name: 'Helix Tech Quarter', tag: 'Research & Innovation', center: [75, -75], color: '#6c8bff', cam: [60, 55, -85],
    desc: 'AI campuses, data cores and robotics labs powered by a district microgrid.' },
  { id: 'harbor', name: 'Neon Harbor', tag: 'Logistics & Drones', center: [75, 75], color: '#ff4fd8', cam: [85, 50, 85],
    desc: 'Cargo hubs, drone ports and canal basins glowing magenta after dark.' },
  { id: 'residential', name: 'Solara Heights', tag: 'Residential', center: [-75, 75], color: '#ffc46b', cam: [-85, 45, 90],
    desc: 'Low-rise arcology living with rooftop gardens and solar skins.' },
  { id: 'park', name: 'Aurora Park', tag: 'Green Space', center: [-75, -75], color: '#5dffa8', cam: [-70, 45, -85],
    desc: 'Forest blocks, ponds and the glass Aurora Dome biosphere.' },
];

export const DISTRICT_NAMES = Object.fromEntries(LOCATIONS.map((l) => [l.id, l.name]));
