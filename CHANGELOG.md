# Changelog

All notable changes to castle are documented in this file.

## [2.2.0] - 2026-12-12 19:58

### Added

- The arrows fly: gravity, the drag of the air, wind with gusts, temperature, pressure and rain all count. An arrow stays where it hits: in the ground, in a wall or in an orc, which then flinches and carries it along.
- A **Weather** button: calm, breeze, storm and frost.

### Changed

- The archers raise their upper body to the angle the arrow leaves at.

## [2.1.0] - 2026-12-12 16:55

### Added

- Six archers on the front wall, in the gaps between the merlons. They stand ready and shoot one shot each when the **Archers: shoot** button is pressed. The arrows do not fly yet.
- The archer is one model, `public/models/archer.glb`, put together from two CC0 packs by Quaternius. The motion of the shot is a separate file, `src/data/archer-shot.json`.

### Changed

- The camera can be zoomed closer.
- The title screen text tells what the scene really does.

### Fixed

- The passage through the gatehouse is open: the foot of the gatehouse no longer blocks its lower part.

### Removed

- The camera nudge buttons, the North, East, West and Fire Catapult buttons and the code behind them.

## [2.0.1] - 2026-12-08 22:00

### Changed

- The soldiers use a free character, the CC0 Orc Cook by Almighty, which has a skeleton and animation clips (walk, idle, run, attack, hurt). It is optimized with glTF-Transform and kept in `public/models`. Credits are in the README.
- `src/mixamo.js` is now `src/characters.js` and loads GLB files. The characters and what they do are in `src/data/soldiers.json`.
- The README no longer says that knights and archers stand on the walls: no free animated model has been found for them.

- A loading screen shows at once and the scene is set up after the first paint, so the page is no longer blank while the terrain and textures are made (about 1.6 seconds of setup).

### Removed

- All Mixamo characters and animations, and the code that loaded them. They were never in the repository.

## [2.0.0] - 2026-12-08 21:50

A new scene made from the ground up.

### Added

- A great fortress made in code, with textures generated in code (stone, roof tiles, planks, cobblestones, cloth).
- Rolling land with hills, mountains, a lake, a river, a moat, wind-blown grass, forests and rocks.
- Water shader for the moat, lake and river.
- Day and night cycle with sun, moon, stars, soft shadows, fog, torches and lit windows, and a time slider.
- Post-processing: ambient occlusion, bloom, tone mapping, color grading, vignette, film grain and SMAA, with a graphics level button and an automatic drop in quality when the frame rate is slow.
- Soldiers with skeletons and animation: an orc host (see 2.0.1).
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
