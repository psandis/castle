// A brain decides what a soldier does. It is called every frame as brain(soldier, delta, world) and gives the soldier commands:
//   soldier.play(clip), soldier.sequence([clips]), soldier.moveTo(x, z, { speed, clip, onArrive })
// The world tells what there is to see: world.soldiers, world.terrainHeight(x, z), world.fortress, world.time.
//
// These are the simple brains for the start of the battle. A smarter brain, for example one driven by an AI,
// is a function with the same shape: register it in `brains` and name it in data/soldiers.json.

const rand = (a, b) => a + Math.random() * (b - a);

export const brains = {
    // Stands on the post, bored
    guard(params) {
        let started = false;
        return (soldier) => {
            if (started) return;
            started = true;
            soldier.play(params.clip, { offset: rand(0, params.offsetMax) });
        };
    },

    // Draws the bow, holds the aim and releases, again and again
    archer(params) {
        let started = false;
        return (soldier) => {
            if (started) return;
            started = true;
            soldier.sequence(params.sequence, { delay: rand(0, params.startDelayMax) });
        };
    },

    // Drills with the sword: stands, slashes, stands, strikes
    swordDrill(params) {
        let started = false;
        return (soldier) => {
            if (started) return;
            started = true;
            soldier.sequence(params.sequence, { delay: rand(0, params.startDelayMax) });
        };
    },

    // Shouts and brandishes at the walls
    orcHost(params) {
        let started = false;
        return (soldier) => {
            if (started) return;
            started = true;
            const clip = params.clips[Math.floor(Math.random() * params.clips.length)];
            soldier.play(clip, { offset: rand(0, params.offsetMax), speed: rand(...params.speedRange) });
        };
    }
};

export function makeBrain(name, params) {
    if (!brains[name]) throw new Error(`There is no brain called ${name}`);
    return brains[name](params);
}
