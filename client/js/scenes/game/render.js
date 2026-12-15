// Отрисовка поля, юнитов и эффектов.

Object.assign(Game.prototype, {

    render() {
        const ctx = this.ctx;
        const ts = CONFIG.TILE_SIZE;
        ctx.imageSmoothingEnabled = false;

        ctx.fillStyle = '#000';
        ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
        ctx.save();
        ctx.scale(this.zoom, this.zoom);
        ctx.translate(-this.cameraX, -this.cameraY);

        // 1. Тайлы
        for (let x = 0; x < this.map.width; x++) {
            for (let y = 0; y < this.map.height; y++) {
                const tile = this.map.tiles[x][y];
                const spriteKey = tile.type === 'TRENCH'
                    ? `TRENCH_${tile.variant != null ? tile.variant : this.map.getTrenchMask(x, y)}`
                    : (typeof tile.type === 'string' && tile.type.startsWith('ROAD'))
                        ? `ROAD_${tile.variant != null ? tile.variant : this.map.getRoadMask(x, y)}`
                        : TILE_TYPES[tile.type].sprite;
                const img = Assets.getImage(spriteKey);
                if (img) ctx.drawImage(img, x * ts, y * ts, ts, ts);
                else { ctx.fillStyle = tile.color; ctx.fillRect(x * ts, y * ts, ts, ts); }
            }
        }

        // 2. Подсветка движения
        if (this.selectedSoldier && this.phase === 'PLAYER' && this.actionMode === 'MOVE') {
            const s = this.selectedSoldier;
            let maxM = s.movePointsLeft;
            ctx.fillStyle = 'rgba(150, 255, 150, 0.25)';
            for (let dx = -maxM; dx <= maxM; dx++) {
                for (let dy = -maxM; dy <= maxM; dy++) {
                    if (this._dist(0, 0, dx, dy) > maxM) continue;
                    const nx = s.x + dx, ny = s.y + dy;
                    const tile = this.map.getTile(nx, ny);
                    if (!tile || !tile.passable) continue;
                    if (this.map.getSoldierAt(nx, ny)) continue;
                    if (s.isVehicle) {
                        const t2 = this.map.getTile(nx + 1, ny);
                        if (!t2 || !t2.passable || this.map.getSoldierAt(nx + 1, ny)) continue;
                    }
                    ctx.fillRect(nx * ts, ny * ts, ts, ts);
                }
            }
            ctx.strokeStyle = 'rgba(150, 255, 150, 0.6)';
            ctx.lineWidth = 1;
            for (let dx = -maxM; dx <= maxM; dx++) {
                for (let dy = -maxM; dy <= maxM; dy++) {
                    if (this._dist(0, 0, dx, dy) > maxM) continue;
                    const nx = s.x + dx, ny = s.y + dy;
                    const tile = this.map.getTile(nx, ny);
                    if (!tile || !tile.passable) continue;
                    if (this.map.getSoldierAt(nx, ny)) continue;
                    if (s.isVehicle) {
                        const t2 = this.map.getTile(nx + 1, ny);
                        if (!t2 || !t2.passable || this.map.getSoldierAt(nx + 1, ny)) continue;
                    }
                    ctx.strokeRect(nx * ts + 0.5, ny * ts + 0.5, ts - 1, ts - 1);
                }
            }
        }

        // 3. Подсветка действий
        if (!this.isRtt && this.selectedSoldier && this.actionMode !== 'MOVE') {
            const s = this.selectedSoldier;
            let radius = 3;
            let color = 'rgba(255, 255, 80, 0.15)';
            if (this.actionMode === 'SHOOT') {
                radius = s.isVehicle ? this._vehicleStats(s).range : (s.weaponType === 'RPG7' ? 5 : WEAPONS[s.weaponType].range);
                color = 'rgba(255, 80, 80, 0.15)';
            } else if (this.actionMode === 'HEAL') { radius = 3; color = 'rgba(80, 180, 255, 0.15)'; }
            else if (this.actionMode === 'BINOCULAR') { radius = 4; color = 'rgba(255, 255, 80, 0.15)'; }
            else if (this.actionMode === 'ENTER' || this.actionMode === 'EXIT') { radius = 2; color = 'rgba(150, 150, 255, 0.2)'; }
            else if (this.actionMode === 'DIG') { radius = 1; color = 'rgba(255, 180, 80, 0.22)'; }
            else if (this.actionMode === 'BUILD_TOWER') { radius = 1; color = 'rgba(100, 190, 255, 0.22)'; }

            ctx.fillStyle = color;
            for (let dx = -radius; dx <= radius; dx++) {
                for (let dy = -radius; dy <= radius; dy++) {
                    if (this._dist(0, 0, dx, dy) > radius) continue;
                    const nx = s.x + dx, ny = s.y + dy;
                    if (!this.map.getTile(nx, ny)) continue;
                    ctx.fillRect(nx * ts, ny * ts, ts, ts);
                }
            }
        }

        // 4. Сгоревшая техника
        this.wrecks.forEach(w => {
            const baseKey = w.team === 'LAZAR' ? 'WRECK_LAZAR' : 'WRECK_CERBER';
            const bmKey = w.team === 'LAZAR' ? 'WRECK_BM_LAZAR' : 'WRECK_BM_CERBER';
            const wreckImg = (w.vehicleType === 'BM' ? (Assets.getImage(bmKey) || Assets.getImage(baseKey)) : Assets.getImage(baseKey));
            if (wreckImg) {
                ctx.drawImage(wreckImg, w.x * ts, w.y * ts, ts * 2, ts);
            } else {
                ctx.fillStyle = '#16110d';
                ctx.beginPath();
                ctx.ellipse(w.x * ts + ts, w.y * ts + ts / 2, ts * 0.9, ts * 0.35, 0, 0, Math.PI * 2);
                ctx.fill();
            }
        });

        // 5. Юниты
        this.map.soldiers.forEach(s => {
            if (s.team === this.playerTeam || this.visibleEnemies.has(s.id)) {
                let spriteKey;
                const pos = this._getUnitRenderPos(s);
                if (s.isTower) {
                    spriteKey = s.team === 'LAZAR' ? 'TOWER_LAZAR' : 'TOWER_CERBER';
                } else if (s.isVehicle) {
                    spriteKey = s.spriteKey ? s.spriteKey() : (s.team === 'LAZAR' ? 'BTR_LAZAR' : 'BTR_CERBER');
                } else {
                    const tile = this.map.getTile(Math.floor(pos.x), Math.floor(pos.y));
                    if (tile.type === 'FOREST') spriteKey = s.team === 'LAZAR' ? 'L_IN_FOREST' : 'C_IN_FOREST';
                    else if (tile.type === 'HOUSE') spriteKey = s.team === 'LAZAR' ? 'L_IN_HOUSE' : 'C_IN_HOUSE';
                    else spriteKey = s.team === 'LAZAR' ? 'LAZAR_S' : 'CERBER_S';
                }

                const img = Assets.getImage(spriteKey);
                const w = s.isVehicle ? ts * 2 : ts;
                if (img) {
                    if (s.isVehicle && this.isRtt) {
                        this._drawRttBtr(ctx, s, img, pos.x, pos.y, w, ts);
                    } else {
                        ctx.drawImage(img, pos.x * ts, pos.y * ts, w, ts);
                    }
                } else {
                    ctx.fillStyle = s.isVehicle ? '#888' : (s.team === 'LAZAR' ? '#4af' : '#f44');
                    if (s.isVehicle) ctx.fillRect(pos.x * ts, pos.y * ts, ts * 2, ts);
                    else { ctx.beginPath(); ctx.arc(pos.x * ts + ts/2, pos.y * ts + ts/2, ts/3, 0, Math.PI*2); ctx.fill(); }
                }

                if (s.classType === 'COMMANDER') {
                    ctx.strokeStyle = '#ffd700';
                    ctx.lineWidth = 2;
                    ctx.strokeRect(pos.x * ts + 1, pos.y * ts + 1, w - 2, ts - 2);
                }
                if (this.isRtt) this._drawRttHealthBar(ctx, s, pos, ts);
            }
        });

        // 6. Огонь и дым
        this.burningWrecks.forEach(w => {
            w.smoke.draw(ctx, ts);
            w.fire.draw(ctx, ts);
        });

        // 7. Быстрые эффекты
        this.effects.forEach(fx => fx.draw(ctx, ts));

        // 8. Туман войны
        ctx.fillStyle = CONFIG.FOG_COLOR;
        for (let x = 0; x < this.map.width; x++) {
            for (let y = 0; y < this.map.height; y++) {
                if (!this._isVisible(x, y)) ctx.fillRect(x * ts, y * ts, ts, ts);
            }
        }

        // 8.1. Точки захвата (видны всегда, поверх тумана)
        if (this.capture) this._drawCapturePoints(ctx, ts);

        // 9. Сетка
        ctx.strokeStyle = CONFIG.GRID_COLOR;
        ctx.beginPath();
        for (let x = 0; x <= this.map.width; x++) { ctx.moveTo(x * ts + 0.5, 0); ctx.lineTo(x * ts + 0.5, this.map.height * ts); }
        for (let y = 0; y <= this.map.height; y++) { ctx.moveTo(0, y * ts + 0.5); ctx.lineTo(this.map.width * ts, y * ts + 0.5); }
        ctx.stroke();

        if (this.isRtt) {
            this._rttMoveMarkers.forEach(marker => {
                const alpha = Math.max(0, marker.life / marker.maxLife);
                if (alpha <= 0) return;
                const color = marker.type === 'attack' ? '255, 90, 90' : '150, 255, 150';
                ctx.strokeStyle = `rgba(${color}, ${alpha})`;
                ctx.fillStyle = `rgba(${color}, ${alpha * 0.18})`;
                ctx.lineWidth = 1.5;
                const cx = marker.x * ts;
                const cy = marker.y * ts;
                const radius = ts * (0.18 + (1 - alpha) * 0.35);
                ctx.beginPath();
                ctx.arc(cx, cy, radius, 0, Math.PI * 2);
                ctx.fill();
                ctx.stroke();
            });
        }

        // 10. Выделение
        if (this.isRtt) {
            ctx.lineWidth = 2;
            (this.selectedUnits || []).forEach(s => {
                if (s.isDead) return;
                const pos = this._getUnitRenderPos(s);
                const w = s.isVehicle ? ts * 2 : ts;
                ctx.strokeStyle = '#9f9';
                ctx.strokeRect(pos.x * ts + 1, pos.y * ts + 1, w - 2, ts - 2);
            });
            if (this.selectedSoldier && !(this.selectedUnits || []).includes(this.selectedSoldier)) {
                const pos = this._getUnitRenderPos(this.selectedSoldier);
                const w = this.selectedSoldier.isVehicle ? ts * 2 : ts;
                ctx.strokeStyle = '#fff';
                ctx.strokeRect(pos.x * ts + 1, pos.y * ts + 1, w - 2, ts - 2);
            }
        } else if (this.selectedSoldier) {
            ctx.strokeStyle = '#fff';
            ctx.lineWidth = 2;
            const w = this.selectedSoldier.isVehicle ? ts * 2 : ts;
            ctx.strokeRect(this.selectedSoldier.x * ts, this.selectedSoldier.y * ts, w, ts);
        }

        // 11. Курсор
        const { x, y } = this.hover;
        if (this.map.getTile(x, y)) {
            ctx.strokeStyle = CONFIG.HOVER_COLOR; ctx.lineWidth = 1;
            ctx.strokeRect(x * ts + 1, y * ts + 1, ts - 2, ts - 2);
        }

        ctx.restore();

        if (this.isRtt && this._rttSelectionBox) {
            const box = this._rttSelectionBox;
            ctx.save();
            ctx.fillStyle = 'rgba(150, 255, 150, 0.12)';
            ctx.strokeStyle = 'rgba(150, 255, 150, 0.9)';
            ctx.lineWidth = 1;
            ctx.fillRect(box.x1, box.y1, box.x2 - box.x1, box.y2 - box.y1);
            ctx.strokeRect(box.x1 + 0.5, box.y1 + 0.5, box.x2 - box.x1 - 1, box.y2 - box.y1 - 1);
            ctx.restore();
        }
    }
});
