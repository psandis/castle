# Castle Siege - 3D Medieval Battle Scene

[Live Demo](https://psandis.github.io/castle/) | [GitHub](https://github.com/psandis/castle)

![Castle Screenshot](screenshot.png)

An interactive 3D medieval scene built with Three.js: a great stone fortress with a moat, a day and night cycle, hills and mountains, an orc host at the gates. Almost everything you see is made in code; the orc is a free character file. The assault itself (orcs charging, ladders, siege towers, catapults) is not built yet.

## What there is

- **Fortress**: curtain wall, round corner towers, wall towers, a gatehouse with a portcullis and a drawbridge on chains, a keep with a great tower, halls and a cobbled yard. The stone, roof tiles, planks and cobblestones are textures generated in code, each with color, normal and roughness maps.
- **Land**: rolling ground that rises into hills and snow-capped mountains, a lake and a river, a moat around the fortress, wind-blown grass, forests, rocks and a road to the gate.
- **Water**: one shader for the moat, lake and river. Waves, the sky mirrored by the angle of view, the glint of the sun or the moon, depth color and foam on the shores.
- **Day and night**: sunrise, day, sunset and night with sun, moon, stars, soft shadows, fog, torches and lit windows. A slider sets the time, and a button runs the cycle.
- **Picture**: ambient occlusion, bloom, tone mapping, color grading, vignette, film grain and SMAA. Graphics can be high, medium or low, and the quality drops by itself if the frame rate is slow.
- **Soldiers**: an orc host outside the gates, with a skeleton and animation clips from a free character file (see Soldiers below). Defenders on the walls are not there yet, because no free animated model has been found for them.

## Controls

- **Mouse or touch**: orbit and zoom the camera.
- **Panel**: camera nudges, the drawbridge and portcullis, the time of day, the graphics level. The Battle buttons are placeholders until the assault is built.
- **P**: toggle the performance overlay.

Address bar helpers for looking around: `?hour=18` sets the time, `?auto=0` stops the day cycle, `?splash=0` skips the title screen, `?quality=low` sets the graphics level and `?cam=x,y,z,tx,ty,tz` places the camera.

## Soldiers

Who stands where and what they do is in data files, not in code:

- `src/data/soldiers.json`: the character files and their sizes, the posts along the walls, the squads on the ground, the camps and the settings of each brain.
- `src/data/weapons.json`: the measures of the weapons.
- `src/brains.js`: a brain decides what a soldier does, as a function `(soldier, delta, world)` that gives commands (`play`, `sequence`, `moveTo`). A smarter brain, for example one driven by an AI, is a function of the same shape.
- `src/characters.js`: loads the characters, clones them with `SkeletonUtils.clone`, gives each an `AnimationMixer`, fastens weapons to the hand bone and carries out the commands.

The orc is `public/models/orc-cook.glb`, optimized with glTF-Transform (textures as WebP at 1024 px, 4.8 MB down to 1.2 MB). Its clips are `walk`, `idle`, `run`, `attack` and `hurt`.

## Getting Started

Requires Node.js 22.12 or newer.

```bash
npm install
npm run dev
```

Opens at `http://127.0.0.1:5181`. The first load takes a few seconds, because the terrain and the textures are made in code.

## Tech Stack

- **Three.js** v0.187.0 - 3D rendering
- **Vite** v8.4.2 - dev server and bundler
- **stats.js** - performance overlay

## Project Structure

```
castle/
├── src/
│   ├── main.js          # Scene, camera, loop and how the parts are put together
│   ├── sky.js           # Sun, moon, stars, lights, fog and the day cycle
│   ├── terrain.js       # Land, moat, grass, forests and rocks
│   ├── water.js         # Water shader
│   ├── textures.js      # Textures made in code
│   ├── fortress.js      # The fortress
│   ├── post.js          # Occlusion, bloom, color grading and edge smoothing
│   ├── characters.js    # Loading, cloning and animating the soldiers
│   ├── brains.js        # What the soldiers do
│   ├── weapons.js       # Weapons made from weapons.json
│   ├── fx.js            # Particles and projectiles (not used yet)
│   ├── controls.js      # Panel buttons
│   └── data/            # soldiers.json, weapons.json
├── public/models/       # The orc (GLB) and its licence
├── public/sounds/       # Audio
├── index.html           # Entry point, title screen and panel
└── vite.config.js       # Dev server (127.0.0.1:5181)
```

## Credits

- **Orc:** "Orc Cook" from the free pack *Free Rigged Game Characters: Orc and War Boar* by Almighty ([almighty3d on itch.io](https://almighty3d.itch.io/free-rigged-orc-and-war-boar), [almighty.you](https://almighty.you/game-characters)), CC0 1.0 (public domain). The licence text is in `public/models/LICENSE-orc-cook.txt`. Optimized for this scene.
- **Sounds:** freesound.org community.

## License

See [MIT](LICENSE)
