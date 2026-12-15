// RTT: выделение и ввод приказов.

Object.assign(Game.prototype, {

    _rttCanvasPoint(e) {
        const rect = this.canvas.getBoundingClientRect();
        const cssWidth = this.canvas.clientWidth || rect.width || this.canvas.width;
        const cssHeight = this.canvas.clientHeight || rect.height || this.canvas.height;
        const scaleX = cssWidth ? this.canvas.width / cssWidth : 1;
        const scaleY = cssHeight ? this.canvas.height / cssHeight : 1;
        return {
            x: (e.clientX - rect.left - (this.canvas.clientLeft || 0)) * scaleX,
            y: (e.clientY - rect.top - (this.canvas.clientTop || 0)) * scaleY
        };
    },

    _rttCanvasToWorld(canvasX, canvasY) {
        return {
            x: canvasX / this.zoom + this.cameraX,
            y: canvasY / this.zoom + this.cameraY
        };
    },

    _rttWorldPoint(e) {
        const p = this._rttCanvasPoint(e);
        const w = this._rttCanvasToWorld(p.x, p.y);
        w.canvasX = p.x;
        w.canvasY = p.y;
        return w;
    },

    _rttUnitAtWorld(wx, wy) {
        const ts = CONFIG.TILE_SIZE;
        let found = null;
        for (const s of this.map.soldiers) {
            if (s.isDead) continue;
            if (s.team !== this.playerTeam && !this.visibleEnemies.has(s.id)) continue;
            const pos = this._getUnitRenderPos(s);
            const w = s.isVehicle ? 2 : 1;
            if (wx >= pos.x * ts && wx < (pos.x + w) * ts &&
                wy >= pos.y * ts && wy < (pos.y + 1) * ts) {
                found = s;
            }
        }
        return found;
    },

    _rttSelectClick(canvasX, canvasY, shift) {
        const world = this._rttCanvasToWorld(canvasX, canvasY);
        const clicked = this._rttUnitAtWorld(world.x, world.y);

        if (clicked && clicked.team === this.playerTeam) {
            if (shift) {
                const idx = this.selectedUnits.indexOf(clicked);
                if (idx >= 0) this.selectedUnits.splice(idx, 1);
                else this.selectedUnits.push(clicked);
            } else {
                this.selectedUnits = [clicked];
            }
            this.selectedSoldier = this.selectedUnits[0] || null;
            this.onSoldierSelected(this.selectedSoldier);
            this.onStateChange();
            return;
        }

        if (clicked && clicked.team === this.enemyTeam && this.visibleEnemies.has(clicked.id)) {
            if (!shift) this.selectedUnits = [];
            this.selectedSoldier = clicked;
            this.onSoldierSelected(clicked);
            this.onStateChange();
            return;
        }

        if (!shift) {
            this.selectedUnits = [];
            this.selectedSoldier = null;
            this.onSoldierSelected(null);
            this.onStateChange();
        }
    },

    _rttSelectBox(box, shift) {
        const ts = CONFIG.TILE_SIZE;
        const selected = [];
        for (const s of this.map.soldiers) {
            if (s.team !== this.playerTeam || s.isDead) continue;
            const pos = this._getUnitRenderPos(s);
            const w = s.isVehicle ? 2 : 1;
            const centerX = (pos.x * ts + (w * ts) / 2 - this.cameraX) * this.zoom;
            const centerY = (pos.y * ts + ts / 2 - this.cameraY) * this.zoom;
            if (centerX >= box.x1 && centerX <= box.x2 &&
                centerY >= box.y1 && centerY <= box.y2) {
                selected.push(s);
            }
        }
        if (shift) {
            for (const s of selected) {
                if (!this.selectedUnits.includes(s)) this.selectedUnits.push(s);
            }
        } else {
            this.selectedUnits = selected;
        }
        this.selectedSoldier = this.selectedUnits[0] || null;
        this.onSoldierSelected(this.selectedSoldier);
        this.onStateChange();
    },

    _rttIssueOrder(e) {
        if (this.phase === 'GAME_OVER') return;
        const units = (this.selectedUnits || []).filter(u =>
            u.team === this.playerTeam && !u.isDead && !u.isTower
        );
        if (!units.length) return;
        const world = this._rttWorldPoint(e);
        const clicked = this._rttUnitAtWorld(world.x, world.y);
        const ts = CONFIG.TILE_SIZE;

        if (clicked && clicked.team === this.enemyTeam && this.visibleEnemies.has(clicked.id)) {
            this._rttOrderAttack(units, clicked);
            const tp = this._getUnitRenderPos(clicked);
            this._rttAddMarker(tp.x + (clicked.isVehicle ? 1 : 0.5), tp.y + 0.5, 'attack');
            this.render();
            return;
        }
        if (clicked && clicked.team === this.playerTeam) return;

        const tx = Math.floor(world.x / ts);
        const ty = Math.floor(world.y / ts);
        this._rttOrderMove(units, tx, ty);
        this._rttAddMarker(tx + 0.5, ty + 0.5, 'move');
        this.render();
    },

    _bindRttInput() {
        this.canvas.addEventListener('mousemove', (e) => {
            if (window.currentGameInstance !== this) return;
            if (this.isDragging) {
                const dx = e.clientX - this.lastMouseX;
                const dy = e.clientY - this.lastMouseY;
                this.cameraX -= dx / this.zoom;
                this.cameraY -= dy / this.zoom;
                this.lastMouseX = e.clientX;
                this.lastMouseY = e.clientY;
                this._clampCamera();
                this.render();
                return;
            }
            if (this._rttSelectionStart) {
                const p = this._rttCanvasPoint(e);
                const start = this._rttSelectionStart;
                if (Math.abs(p.x - start.x) > 3 || Math.abs(p.y - start.y) > 3) {
                    this._rttSelectionBox = {
                        x1: Math.min(start.x, p.x),
                        y1: Math.min(start.y, p.y),
                        x2: Math.max(start.x, p.x),
                        y2: Math.max(start.y, p.y)
                    };
                    this.render();
                }
                return;
            }
            const world = this._rttWorldPoint(e);
            const x = Math.floor(world.x / CONFIG.TILE_SIZE);
            const y = Math.floor(world.y / CONFIG.TILE_SIZE);
            if (x !== this.hover.x || y !== this.hover.y) {
                this.hover = { x, y };
                this.render();
            }
        });

        this.canvas.addEventListener('mousedown', (e) => {
            if (window.currentGameInstance !== this) return;
            if (e.button === 1) {
                this.isDragging = true;
                this.lastMouseX = e.clientX;
                this.lastMouseY = e.clientY;
                e.preventDefault();
                return;
            }
            if (this.phase === 'GAME_OVER') return;
            if (e.button === 0) {
                const p = this._rttCanvasPoint(e);
                this._rttSelectionStart = { x: p.x, y: p.y, shift: e.shiftKey };
                this._rttSelectionBox = null;
                e.preventDefault();
                return;
            }
            if (e.button === 2) {
                e.preventDefault();
                this._rttIssueOrder(e);
            }
        });

        this.canvas.addEventListener('mouseup', (e) => {
            if (window.currentGameInstance !== this) return;
            if (e.button === 1) {
                this.isDragging = false;
                return;
            }
            if (e.button === 0 && this._rttSelectionStart) {
                const start = this._rttSelectionStart;
                const box = this._rttSelectionBox;
                this._rttSelectionStart = null;
                this._rttSelectionBox = null;
                if (box) this._rttSelectBox(box, start.shift);
                else this._rttSelectClick(start.x, start.y, start.shift);
                this.render();
            }
        });

        this._rttWindowMouseUp = (e) => {
            if (window.currentGameInstance !== this) return;
            if (e.button === 1) this.isDragging = false;
            if (e.button === 0 && this._rttSelectionStart) {
                this._rttSelectionStart = null;
                this._rttSelectionBox = null;
                this.render();
            }
        };
        window.addEventListener('mouseup', this._rttWindowMouseUp);
        this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

        this.canvas.addEventListener('wheel', (e) => {
            if (window.currentGameInstance !== this) return;
            e.preventDefault();
            const zoomDirection = e.deltaY < 0 ? 1 : -1;
            const zoomFactor = 1 + (CONFIG.ZOOM_STEP * zoomDirection);
            const newZoom = Math.max(CONFIG.MIN_ZOOM, Math.min(CONFIG.MAX_ZOOM, this.zoom * zoomFactor));
            if (newZoom === this.zoom) return;
            const centerScreenX = this.canvas.width / 2;
            const centerScreenY = this.canvas.height / 2;
            const worldCenterX = (centerScreenX / this.zoom) + this.cameraX;
            const worldCenterY = (centerScreenY / this.zoom) + this.cameraY;
            this.zoom = newZoom;
            this.cameraX = worldCenterX - (centerScreenX / this.zoom);
            this.cameraY = worldCenterY - (centerScreenY / this.zoom);
            this._clampCamera();
            this.render();
        }, { passive: false });
    }
});
