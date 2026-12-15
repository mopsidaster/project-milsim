// RTT: полоски здоровья и анимация БТР.

Object.assign(Game.prototype, {

    _drawRttHealthBar(ctx, s, pos, ts) {
        const unitWidth = (s.isVehicle ? 2 : 1) * ts;
        const barWidth = s.isVehicle ? unitWidth * 0.8 : ts * 0.8;
        const barHeight = 2;
        const x = pos.x * ts + (unitWidth - barWidth) / 2;
        const y = pos.y * ts - 3;
        const ratio = s.maxHp > 0 ? Math.max(0, Math.min(1, s.hp / s.maxHp)) : 0;
        ctx.fillStyle = 'rgba(0, 0, 0, 0.7)';
        ctx.fillRect(x - 0.5, y - 0.5, barWidth + 1, barHeight + 1);
        ctx.fillStyle = s.team === this.playerTeam ? '#86e086' : '#e07070';
        ctx.fillRect(x, y, barWidth * ratio, barHeight);
    },

    _drawRttBtr(ctx, unit, img, tileX, tileY, w, h) {
        const ts = CONFIG.TILE_SIZE;
        const px = tileX * ts;
        const py = tileY * ts;
        const flip = unit.rttFacing > 0;
        const isBm = unit.vehicleType === 'BM';

        if (flip) {
            ctx.save();
            ctx.translate(px + w, py);
            ctx.scale(-1, 1);
            ctx.drawImage(img, 0, 0, w, h);
            ctx.restore();
        } else {
            ctx.drawImage(img, px, py, w, h);
        }

        if (!img.width || !img.height) return;
        const wheels = isBm
            ? [
                { x: 0.189655, y: 0.790917 },
                { x: 0.772414, y: 0.790917 }
            ]
            : [
                { x: 0.216296, y: 0.795863 },
                { x: 0.396924, y: 0.795863 },
                { x: 0.622055, y: 0.795863 },
                { x: 0.798757, y: 0.795863 }
            ];
        const clipRX = (isBm ? 0.094828 : 0.045812) * w;
        const clipRY = (isBm ? 0.185477 : 0.125899) * h;
        const dotRX = (isBm ? 0.057 : 0.062173) * w;
        const dotRY = (isBm ? 0.112 : 0.170863) * h;
        const angle = unit.rttWheelAngle || 0;

        for (const wheel of wheels) {
            const u = flip ? 1 - wheel.x : wheel.x;
            const cx = px + u * w;
            const cy = py + wheel.y * h;

            ctx.save();
            ctx.beginPath();
            ctx.ellipse(cx, cy, clipRX, clipRY, 0, 0, Math.PI * 2);
            ctx.clip();
            ctx.imageSmoothingEnabled = true;
            if (flip) {
                ctx.translate(px + w, py);
                ctx.scale(-1, 1);
            } else {
                ctx.translate(px, py);
            }
            ctx.scale(w / img.width, h / img.height);
            const sx = wheel.x * img.width;
            const sy = wheel.y * img.height;
            ctx.translate(sx, sy);
            ctx.rotate(flip ? -angle : angle);
            ctx.translate(-sx, -sy);
            ctx.drawImage(img, 0, 0);
            ctx.restore();

            ctx.save();
            ctx.fillStyle = 'rgba(210, 210, 185, 0.45)';
            for (let i = 0; i < 4; i++) {
                const a = angle + i * Math.PI / 2;
                const dx = Math.cos(a) * dotRX;
                const dy = Math.sin(a) * dotRY;
                ctx.beginPath();
                ctx.arc(cx + dx, cy + dy, 0.5, 0, Math.PI * 2);
                ctx.fill();
            }
            ctx.restore();
        }
    }
});
