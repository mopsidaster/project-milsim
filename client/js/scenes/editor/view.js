// Отрисовка редактора, масштабирование и обновление HUD.

Object.assign(Editor.prototype, {

    _fitCanvas() {
        const maxWidth = Math.max(200, window.innerWidth - 280);
        const maxHeight = Math.max(200, window.innerHeight - 120);
        const fitScale = Math.min(1, maxWidth / this.canvas.width, maxHeight / this.canvas.height);
        const scale = fitScale * this.zoom;
        this.canvas.style.width = Math.floor(this.canvas.width * scale) + 'px';
        this.canvas.style.height = Math.floor(this.canvas.height * scale) + 'px';
        const zoomEl = document.getElementById('editor-zoom-value');
        if (zoomEl) zoomEl.textContent = Math.round(this.zoom * 100) + '%';
    },

    _setZoom(value, clientX = null, clientY = null) {
        const clamped = Math.max(this.minZoom, Math.min(this.maxZoom, value));
        if (Math.abs(clamped - this.zoom) < 0.0001) return;
        const wrap = document.getElementById('editor-canvas-wrap');
        let anchor = null;
        if (wrap && typeof wrap.getBoundingClientRect === 'function') {
            const wrapRect = wrap.getBoundingClientRect();
            const anchorX = clientX == null ? wrapRect.left + wrap.clientWidth / 2 : clientX;
            const anchorY = clientY == null ? wrapRect.top + wrap.clientHeight / 2 : clientY;
            const oldRect = this.canvas.getBoundingClientRect();
            anchor = {
                ratioX: oldRect.width ? (anchorX - oldRect.left) / oldRect.width : 0.5,
                ratioY: oldRect.height ? (anchorY - oldRect.top) / oldRect.height : 0.5,
                x: anchorX,
                y: anchorY,
                wrap
            };
        }
        this.zoom = clamped;
        this._fitCanvas();
        if (anchor) {
            const wrapRect = anchor.wrap.getBoundingClientRect();
            const newRect = this.canvas.getBoundingClientRect();
            anchor.wrap.scrollLeft = anchor.ratioX * newRect.width - (anchor.x - wrapRect.left);
            anchor.wrap.scrollTop = anchor.ratioY * newRect.height - (anchor.y - wrapRect.top);
        }
    },

    zoomIn() { this._setZoom(this.zoom * 1.25); },

    zoomOut() { this._setZoom(this.zoom / 1.25); },

    resetZoom() {
        this.zoom = 1;
        this._fitCanvas();
        const wrap = document.getElementById('editor-canvas-wrap');
        if (wrap) { wrap.scrollLeft = 0; wrap.scrollTop = 0; }
    },

    _getCanvasMetrics() {
        const rect = this.canvas.getBoundingClientRect();
        const width = this.canvas.clientWidth || rect.width;
        const height = this.canvas.clientHeight || rect.height;
        return {
            left: rect.left + (this.canvas.clientLeft || 0),
            top: rect.top + (this.canvas.clientTop || 0),
            width,
            height
        };
    },

    _updateHud() {
        const { x, y } = this.hover;
        const tile = this.map.getTile(x, y);
        const soldier = this.map.getSoldierAt(x, y);

        if (!tile) {
            this.coordsEl.textContent = '—';
            this.typeEl.textContent = '—';
        } else {
            this.coordsEl.textContent = `(${x}, ${y})`;
            const capture = CaptureMode.ensure(this.map);
            const point = capture.points.find(p => p.x === x && p.y === y);
            const spawn = capture.spawns.find(s => s.x === x && s.y === y);
            const vehicleSpawn = capture.vehicleSpawns.find(s => s.x === x && s.y === y);
            if (soldier) {
                this.typeEl.textContent = soldier.isTower
                    ? `Вышка (${TEAMS[soldier.team].name})`
                    : (soldier.isVehicle
                        ? `${soldier.getLabel ? soldier.getLabel() : 'БТР'} (${TEAMS[soldier.team].name})`
                        : `${CLASSES[soldier.classType].label} (${TEAMS[soldier.team].name})`);
            } else if (point) {
                this.typeEl.textContent = `Точка «${point.name}» (зона ${point.zone})`;
            } else if (vehicleSpawn) {
                this.typeEl.textContent = `Возрождение техники (${TEAMS[vehicleSpawn.team].name})`;
            } else if (spawn) {
                this.typeEl.textContent = `Возрождение команды (${TEAMS[spawn.team].name})`;
            } else {
                this.typeEl.textContent = TILE_TYPES[tile.type].label;
            }
        }
        const modeLabel = (CONFIG.GAME_MODES.find(m => m.id === this.selectedMode) || {}).label || this.selectedMode;
        this.nameEl.textContent = `${this.mapName} | ${this.selectedTeamSize.label} | ${modeLabel}`;
    },

    render() {
        const ctx = this.ctx;
        const ts = CONFIG.TILE_SIZE;

        ctx.imageSmoothingEnabled = false;

        ctx.fillStyle = '#000';
        ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);

        // Тайлы
        for (let x = 0; x < this.map.width; x++) {
            for (let y = 0; y < this.map.height; y++) {
                const tile = this.map.tiles[x][y];
                const spriteKey = tile.type === 'TRENCH'
                    ? `TRENCH_${tile.variant != null ? tile.variant : this.map.getTrenchMask(x, y)}`
                    : (typeof tile.type === 'string' && tile.type.startsWith('ROAD'))
                        ? `ROAD_${tile.variant != null ? tile.variant : this.map.getRoadMask(x, y)}`
                        : TILE_TYPES[tile.type].sprite;
                const img = Assets.getImage(spriteKey);

                if (img) {
                    ctx.drawImage(img, x * ts, y * ts, ts, ts);
                } else {
                    ctx.fillStyle = tile.color;
                    ctx.fillRect(x * ts, y * ts, ts, ts);
                }
            }
        }

        // Сетка
        ctx.strokeStyle = CONFIG.GRID_COLOR;
        ctx.beginPath();
        for (let x = 0; x <= this.map.width; x++) { ctx.moveTo(x * ts + 0.5, 0); ctx.lineTo(x * ts + 0.5, this.map.height * ts); }
        for (let y = 0; y <= this.map.height; y++) { ctx.moveTo(0, y * ts + 0.5); ctx.lineTo(this.map.width * ts, y * ts + 0.5); }
        ctx.stroke();

        // Юниты
        this.map.soldiers.forEach(s => {
            let spriteKey;
            if (s.isVehicle) {
                spriteKey = s.spriteKey ? s.spriteKey() : (s.team === 'LAZAR' ? 'BTR_LAZAR' : 'BTR_CERBER');
            } else {
                const tile = this.map.getTile(s.x, s.y);
                if (tile.type === 'FOREST') spriteKey = s.team === 'LAZAR' ? 'L_IN_FOREST' : 'C_IN_FOREST';
                else if (tile.type === 'HOUSE') spriteKey = s.team === 'LAZAR' ? 'L_IN_HOUSE' : 'C_IN_HOUSE';
                else spriteKey = s.team === 'LAZAR' ? 'LAZAR_S' : 'CERBER_S';
            }

            const img = Assets.getImage(spriteKey);
            if (img) {
                const w = s.isVehicle ? ts * 2 : ts;
                ctx.drawImage(img, s.x * ts, s.y * ts, w, ts);
            } else {
                ctx.fillStyle = s.isVehicle ? '#888' : (s.team === 'LAZAR' ? '#4af' : '#f44');
                if (s.isVehicle) ctx.fillRect(s.x * ts, s.y * ts, ts * 2, ts);
                else { ctx.beginPath(); ctx.arc(s.x * ts + ts/2, s.y * ts + ts/2, ts/3, 0, Math.PI*2); ctx.fill(); }
            }

            if (s.classType === 'COMMANDER') {
                ctx.strokeStyle = '#ffd700';
                ctx.lineWidth = 2;
                ctx.strokeRect(s.x * ts + 1, s.y * ts + 1, (s.isVehicle ? ts*2 : ts) - 2, ts - 2);
            }
        });

        // Маркеры режима «Захват точки»
        this._drawEditorCapture(ctx, ts);

        // Курсор
        const { x, y } = this.hover;
        if (this.map.getTile(x, y)) {
            ctx.strokeStyle = CONFIG.HOVER_COLOR;
            ctx.lineWidth = 2;
            const isVehicleTool = this.currentTool.includes('BTR') || this.currentTool.includes('BM') ||
                this.currentTool === 'CAPTURE_VEHICLE_SPAWN';
            ctx.strokeRect(x * ts + 1, y * ts + 1, (isVehicleTool ? ts * 2 : ts) - 2, ts - 2);
        }
    },

    _drawEditorCapture(ctx, ts) {
        if (this.selectedMode !== 'CAPTURE') return;
        const capture = CaptureMode.ensure(this.map);
        const teamRgba = (team, alpha) => team === 'LAZAR'
            ? `rgba(74, 175, 255, ${alpha})`
            : team === 'CERBER' ? `rgba(255, 68, 68, ${alpha})` : `rgba(240, 240, 240, ${alpha})`;

        capture.points.forEach(p => {
            const zone = p.zone || 0;
            ctx.fillStyle = teamRgba(null, 0.12);
            for (let dx = -zone; dx <= zone; dx++) {
                for (let dy = -zone; dy <= zone; dy++) {
                    if (!this.map.getTile(p.x + dx, p.y + dy)) continue;
                    ctx.fillRect((p.x + dx) * ts, (p.y + dy) * ts, ts, ts);
                }
            }
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
            ctx.lineWidth = 2;
            ctx.strokeRect((p.x - zone) * ts + 1, (p.y - zone) * ts + 1, (zone * 2 + 1) * ts - 2, (zone * 2 + 1) * ts - 2);

            const cx = p.x * ts + ts / 2;
            const cy = p.y * ts + ts / 2;
            ctx.beginPath();
            ctx.arc(cx, cy, ts * 0.42, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(30, 30, 30, 0.9)';
            ctx.fill();
            ctx.strokeStyle = '#fff';
            ctx.lineWidth = 2;
            ctx.stroke();
            ctx.fillStyle = '#ffd700';
            ctx.font = `bold ${Math.max(8, Math.floor(ts * 0.5))}px Arial`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('★', cx, cy + 1);

            ctx.font = 'bold 10px Arial';
            ctx.textBaseline = 'bottom';
            const labelY = (p.y - zone) * ts - 4;
            ctx.lineWidth = 3;
            ctx.strokeStyle = 'rgba(0, 0, 0, 0.8)';
            ctx.strokeText(p.name, cx, labelY);
            ctx.fillStyle = '#fff';
            ctx.fillText(p.name, cx, labelY);
            ctx.textAlign = 'start';
            ctx.textBaseline = 'alphabetic';
        });

        const drawSpawn = (s, label, width) => {
            const color = s.team === 'LAZAR' ? '#4af' : '#f44';
            ctx.fillStyle = teamRgba(s.team, 0.28);
            ctx.fillRect(s.x * ts, s.y * ts, width * ts, ts);
            ctx.strokeStyle = color;
            ctx.lineWidth = 2;
            ctx.strokeRect(s.x * ts + 1, s.y * ts + 1, width * ts - 2, ts - 2);
            ctx.fillStyle = '#fff';
            ctx.font = 'bold 10px Arial';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(label, s.x * ts + (width * ts) / 2, s.y * ts + ts / 2);
            ctx.textAlign = 'start';
            ctx.textBaseline = 'alphabetic';
        };
        capture.spawns.forEach(s => drawSpawn(s, 'П', 1));
        capture.vehicleSpawns.forEach(s => drawSpawn(s, 'Т', 2));
    }
});
