# Changelog

All notable changes to castle are documented in this file.

## [2.0.0] - 2026-12-08 21:50

A new scene made from the ground up.

### Added

- A great fortress made in code, with textures generated in code (stone, roof tiles, planks, cobblestones, cloth).
- Rolling land with hills, mountains, a lake, a river, a moat, wind-blown grass, forests and rocks.
- Water shader for the moat, lake and river.
- Day and night cycle with sun, moon, stars, soft shadows, fog, torches and lit windows, and a time slider.
- Post-processing: ambient occlusion, bloom, tone mapping, color grading, vignette, film grain and SMAA, with a graphics level button and an automatic drop in quality when the frame rate is slow.
- Soldiers with real skeletons and motion-captured animation (Mixamo, kept out of git): archers that draw, aim and shoot, knights and paladins on the walls, in the yard and on the bank, and an orc host with axes.
- Data files for the soldiers and the weapons (`src/data`), and brains (`src/brains.js`) that decide what a soldier does, so that another brain, such as one driven by an AI, can be plugged in.
- Particles and projectiles (`src/fx.js`), not used yet.

### Changed

- Three.js 0.174.0 to 0.187.0 and Vite 6.2.2 to 8.4.2, which also clears the vulnerabilities (`npm audit` reports none).
- `THREE.Clock` replaced by `THREE.Timer`.
- Node.js 22.12 or newer is required (`engines`), and the deploy workflow uses Node 24 and the current actions.
- The dev server listens on 127.0.0.1:5181.
- The repository and the package are named castle (was castle3d), and the Pages address is `/castle/`.

### Removed

- The old castle, the old walking knights, archers and catapults and their path data.

### Not done yet

- The assault: orcs charging, ladders, siege towers, a battering ram and catapults.
- A free look around in place with the camera.
