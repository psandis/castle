import * as THREE from 'three';

// Share a sprite material for each health value. Depth testing hides units behind walls.
export function createHealthBars(orcs, guards, rules) {
    const materials = new Map();
    function label(hp, max) {
        const key = hp + '/' + max;
        if (materials.has(key)) return materials.get(key);
        const canvas = document.createElement('canvas');
        canvas.width = 160;
        canvas.height = 64;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#160e09';
        ctx.fillRect(0, 0, 160, 64);
        ctx.fillStyle = '#fff4d6';
        ctx.font = 'bold 36px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(hp + ' HP', 80, 36);
        const fraction = hp / max;
        ctx.fillStyle = fraction > 0.6 ? '#8ada73' : fraction > 0.3 ? '#ffc259' : '#ff674b';
        ctx.fillRect(5, 45, 150 * fraction, 14);
        const map = new THREE.CanvasTexture(canvas);
        map.colorSpace = THREE.SRGBColorSpace;
        const material = new THREE.SpriteMaterial({ map, depthWrite: false, toneMapped: false });
        materials.set(key, material);
        return material;
    }

    const markers = [...orcs, ...guards].map(unit => {
        const max = unit.kind === 'orc' ? rules.orcHealth : rules.guardHealth;
        const bar = new THREE.Sprite(label(max, max));
        bar.position.y = (unit.kind === 'orc' ? 3.55 : 3.2) / unit.holder.scale.y;
        unit.holder.add(bar);
        return { unit, bar, max };
    });
    return (camera, enabled) => {
        for (const { unit, bar, max } of markers) {
            const distance = camera.position.distanceTo(unit.holder.position);
            bar.visible = enabled && !unit.dead && distance < (unit.hp < max ? 65 : unit.staged && !unit.crew ? 12 : 24);
            if (!bar.visible) continue;
            bar.material = label(unit.hp, max);
            const width = Math.max(0.9, Math.min(2.1, distance * 0.085)) / unit.holder.scale.y;
            bar.scale.set(width, width * 0.4, 1);
        }
    };
}
