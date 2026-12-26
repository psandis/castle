# Castle Siege - 3D Medieval Battle Scene

[Live Demo](https://psandis.github.io/castle/) | [GitHub](https://github.com/psandis/castle)

![Castle Screenshot](screenshot.png)

An interactive 3D medieval scene built with Three.js: a great stone fortress with a moat, a day and night cycle, hills and mountains, an orc host at the gates and archers on the front wall. Almost everything you see is made in code; the orc and the archer are built from free CC0 assets. The orcs can storm the gate. Ladders, siege towers and catapults are still out of scope.

## What there is

- **Fortress**: curtain wall, round corner towers, wall towers, a gatehouse with a portcullis and a drawbridge on chains, a keep with a great tower, halls and a cobbled yard. The stone, roof tiles, planks and cobblestones are textures generated in code, each with color, normal and roughness maps.
- **Land**: rolling ground that rises into hills and snow-capped mountains, a lake and a river, a moat around the fortress, wind-blown grass, forests, rocks and a road to the gate.
- **Water**: one shader for the moat, lake and river. Waves, the sky mirrored by the angle of view, the glint of the sun or the moon, depth color and foam on the shores.
- **Day and night**: sunrise, day, sunset and night with sun, moon, stars, soft shadows, fog, torches and lit windows. A slider sets the time, and a button runs the cycle.
- **Picture**: ambient occlusion, bloom, tone mapping, color grading, vignette, film grain and SMAA. Graphics can be high, medium or low, and the quality drops by itself if the frame rate is slow.
- **Soldiers**: an orc host outside the gates, with a skeleton and animation clips from a free character file (see Soldiers below). 
- **Archers**: eight archers on the wall and three guards behind the portcullis fire automatically during the assault.
- **Arrows**: they fly with gravity, air drag, wind with gusts, temperature, pressure and rain, and stay in the ground, the walls or the orc they hit. One hit staggers an orc and a second brings it down. The values are estimates, not measurements.

## Battle

**Start ram siege** sends a covered battering ram along the road and across the main drawbridge. Two of the 54 orcs start inside the courtyard. Each attacks one winch. Two sword guards give chase after a short, variable delay. If both saboteurs die while a winch is still working, the defenders win. If the winches break first, the orcs flee and the guards pursue them while the assault continues. Both winches must break before the bridge falls. The ram stops at the bank until the deck is fully down. The portcullis remains closed.

Four orcs start at the handles. Reinforcements fill six stations and replace casualties. The ram requires at least three operators to move or strike. The bridge widens in this mode so the operators can walk beside the wheels.

The three gate guards move to the gatehouse roof and join the eight wall archers. They prioritize the crew. Two reserves slip past the cart and strike the same bars with axes. When the portcullis breaks, the orcs rush through the passage. The two yard guards wait behind it, and the castle falls only when both are dead and an orc stands in the courtyard. The defenders win if fewer than three attackers survive before the breach, or if they eliminate all attackers after it.

The camera shows the sabotage, then the falling bridge, then follows the ram. Moving the camera ends automatic tracking. **Follow ram** resumes tracking. The HUD shows gate HP, crew, ram strikes and axe hits.

**Attack on foot** restores the troops, clears practice arrows and lowers the bridge while keeping the portcullis down. The 54 orcs converge from three camps, form three files and hack through the bars. The guards shoot through the gaps. Once the gate gives way, the orcs strike the guards at close range. The first orc into the courtyard wins the battle for the attackers. The defenders win if they kill every orc first.

When the castle falls, up to five orcs run in with burning axes and set fire to the houses, the halls and the keep door. The fire then spreads to the keep and the great tower. **View fire** moves the camera to it, and **Reset battle** puts it out.

**View gate** moves the camera to the bridge. **Reset battle** returns to practice mode, where you can operate the bridge and fire volleys manually. The scene starts at 09:00 with the day cycle off. Weather and time remain adjustable throughout.

The battle settings in `src/data/soldiers.json` control health, damage, movement speed and strike interval. Run `npm test` to check the assault and reset logic.

## Controls

- **Mouse or touch**: drag to orbit, scroll to zoom, right-drag to move.
- **Panel**: the drawbridge and portcullis, **Archers: shoot**, the time of day, the weather, the graphics level.
- **H** toggles the battle display and health bars. The display stays visible when the controls close. It shows elapsed time, gate durability, survivors, wounded orcs, casualties, defenders and arrow accuracy. Wounded orcs count as survivors. Zoom in to see individual HP. Wounded units remain marked at longer range.
- **P** toggles the performance overlay, initially hidden.

Address bar helpers for looking around: `?hour=18` sets the time, `?auto=1` starts the day cycle, `?splash=0` skips the title screen, `?quality=low` sets the graphics level and `?cam=x,y,z,tx,ty,tz` places the camera.

## Soldiers

The scene uses the following settings and behavior modules:

- `src/data/soldiers.json`: the character files and their sizes, the posts along the walls, the squads on the ground, the camps and the settings of each brain.
- `src/data/weapons.json`: the measures of the weapons.
- `src/brains.js`: a brain decides what a soldier does, as a function `(soldier, delta, world)` that gives commands (`play`, `sequence`, `moveTo`). A smarter brain, for example one driven by an AI, is a function of the same shape.
- `src/characters.js`: loads the characters, clones them with `SkeletonUtils.clone`, gives each an `AnimationMixer`, fastens weapons to the hand bone and carries out the commands.

The orc is `public/models/orc-cook.glb`, optimized with glTF-Transform (textures as WebP at 1024 px, 4.8 MB down to 1.2 MB). Its clips are `walk`, `idle`, `run`, `attack` and `hurt`.

The archer is `public/models/archer.glb`, and the motion of the shot is in `src/data/archer-shot.json`. Where the wall archers stand and how far they may turn in practice is in the `archers` part of `src/data/soldiers.json`. The bow, the string, the arrow and the quiver are drawn in code (`src/archers.js`). The arrow, the bow strength and the scatter are in `src/data/ballistics.json`, and the weather presets are in `src/data/weather.json`.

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
│   ├── patrol.js        # Courtyard guards and sword animations
│   ├── fire.js          # Flames, smoke and light of the burning castle
│   ├── siege.js         # Ram crew, bridge approach and breach
│   ├── ram.js           # Covered ram, wheels and suspended beam
│   ├── health.js        # Health markers
│   ├── battle.js        # Assault routes, gate guards, damage and victory conditions
│   ├── brains.js        # What the soldiers do
│   ├── archers.js       # The archers on the wall
│   ├── arrows.js        # Arrow flight and hits
│   ├── ballistics.js    # Drag, wind and gravity for the arrows
│   ├── weapons.js       # Weapons made from weapons.json
│   ├── fx.js            # Particles and projectiles (not used yet)
│   ├── controls.js      # Panel buttons
│   └── data/            # soldiers, weapons, archer motion, ballistics and weather
├── public/models/       # The orc and the archer (GLB) and their licences
├── public/sounds/       # Audio (not used now)
├── index.html           # Entry point, title screen and panel
└── vite.config.js       # Dev server (127.0.0.1:5181)
```

## Credits

- **Orc:** "Orc Cook" from the free pack *Free Rigged Game Characters: Orc and War Boar* by Almighty ([almighty3d on itch.io](https://almighty3d.itch.io/free-rigged-orc-and-war-boar), [almighty.you](https://almighty.you/game-characters)), CC0 1.0 (public domain). The licence text is in `public/models/LICENSE-orc-cook.txt`. Optimized for this scene.
- **Archer:** built from [Universal Base Characters](https://quaternius.itch.io/universal-base-characters) and [Modular Character Outfits - Fantasy](https://quaternius.itch.io/modular-character-outfits-fantasy) by Quaternius, CC0 1.0 (public domain). See `public/models/LICENSE-archer.txt`. The hood, hair, colors and motion are changed or made for this scene.
- **Sounds:** freesound.org community.

## License

See [MIT](LICENSE)
