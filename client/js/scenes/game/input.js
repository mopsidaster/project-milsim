// Управление камерой и ввод в пошаговом режиме.

Object.assign(Game.prototype, {

    _bindKeyboard() {
        this._onKeyDown = (e) => {
            if (e.key === 'w' || e.key === 'W' || e.key === 'ArrowUp') this.keys.w = true;
            if (e.key === 's' || e.key === 'S' || e.key === 'ArrowDown') this.keys.s = true;
            if (e.key === 'a' || e.key === 'A' || e.key === 'ArrowLeft') this.keys.a = true;
            if (e.key === 'd' || e.key === 'D' || e.key === 'ArrowRight') this.keys.d = true;
        };
        this._onKeyUp = (e) => {
            if (e.key === 'w' || e.key === 'W' || e.key === 'ArrowUp') this.keys.w = false;
            if (e.key === 's' || e.key === 'S' || e.key === 'ArrowDown') this.keys.s = false;
            if (e.key === 'a' || e.key === 'A' || e.key === 'ArrowLeft') this.keys.a = false;
            if (e.key === 'd' || e.key === 'D' || e.key === 'ArrowRight') this.keys.d = false;
        };
        window.addEventListener('keydown', this._onKeyDown);
        window.addEventListener('keyup', this._onKeyUp);
    },

    resetCamera() {
        this.zoom = 1.0;
        this.cameraX = 0;
        this.cameraY = 0;
        this._clampCamera();
        this.render();
    },

    _bindInput() {
        const coords = (e) => {
            const rect = this.canvas.getBoundingClientRect();
            const worldX = (e.clientX - rect.left) / this.zoom + this.cameraX;
            const worldY = (e.clientY - rect.top) / this.zoom + this.cameraY;
            return { x: Math.floor(worldX / CONFIG.TILE_SIZE), y: Math.floor(worldY / CONFIG.TILE_SIZE) };
        };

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
            const { x, y } = coords(e);
            if (x !== this.hover.x || y !== this.hover.y) { this.hover = { x, y }; this.render(); }
        });

        this.canvas.addEventListener('mousedown', (e) => {
            if (window.currentGameInstance !== this) return;
            if (e.button === 1 || (e.button === 0 && e.shiftKey)) {
                this.isDragging = true; this.lastMouseX = e.clientX; this.lastMouseY = e.clientY; return;
            }
            if (this.phase !== 'PLAYER') return;
            const { x, y } = coords(e);
            if (e.button === 0) this._handleLeftClick(x, y);
            else if (e.button === 2) {
                this.selectedSoldier = null; this.actionMode = 'MOVE';
                this.onSoldierSelected(null); this.onStateChange(); this.render();
            }
        });

        this.canvas.addEventListener('dblclick', (e) => {
            if (window.currentGameInstance !== this) return;
            if (this.phase !== 'PLAYER') return;
            const { x, y } = coords(e);
            const clicked = this.map.getSoldierAt(x, y);
            if (clicked && clicked.team === this.enemyTeam && this.visibleEnemies.has(clicked.id)) {
                this.onSoldierSelected(clicked);
            }
        });

        window.addEventListener('mouseup', () => { this.isDragging = false; });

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
            this._clampCamera(); this.render();
        }, { passive: false });
    },

    _clampCamera() {
        const maxX = Math.max(0, (this.map.width * CONFIG.TILE_SIZE) - (this.canvas.width / this.zoom));
        const maxY = Math.max(0, (this.map.height * CONFIG.TILE_SIZE) - (this.canvas.height / this.zoom));
        this.cameraX = Math.max(0, Math.min(this.cameraX, maxX));
        this.cameraY = Math.max(0, Math.min(this.cameraY, maxY));
    },

    _handleLeftClick(x, y) {
        const clicked = this.map.getSoldierAt(x, y);
        const tile = this.map.getTile(x, y);

        if (this.selectedSoldier && this.actionMode === 'DIG') {
            this._handleDig(this.selectedSoldier, x, y);
            return;
        }

        if (this.selectedSoldier && this.actionMode === 'BUILD_TOWER') {
            this._handleBuildTower(this.selectedSoldier, x, y);
            return;
        }

        if (clicked && clicked.isTower && this.actionMode === 'MOVE') {
            if (clicked.team === this.enemyTeam && !this.visibleEnemies.has(clicked.id)) return;
            this.selectedSoldier = null;
            this.actionMode = 'MOVE';
            this.onSoldierSelected(clicked);
            this.onStateChange();
            this.render();
            return;
        }

        if (this.selectedSoldier && !this.selectedSoldier.isVehicle &&
            clicked && clicked.isVehicle && clicked.team === this.playerTeam) {
            this._enterVehicle(this.selectedSoldier, clicked);
            return;
        }

        if (clicked && clicked.team === this.playerTeam) {
            if (this.selectedSoldier === clicked) return;
            this.selectedSoldier = clicked;
            this.actionMode = 'MOVE';
            this.onSoldierSelected(clicked);
            this.onStateChange();
            this.render();
            return;
        }

        if (!this.selectedSoldier) {
            if (clicked && clicked.team === this.enemyTeam && this.visibleEnemies.has(clicked.id)) {
                this.onSoldierSelected(clicked);
            }
            return;
        }

        if (this.actionMode === 'ENTER') {
            if (clicked && clicked.isVehicle && clicked.team === this.playerTeam) this._enterVehicle(this.selectedSoldier, clicked);
            else this.onMessage('Выберите союзный БТР');
            return;
        }

        if (this.actionMode === 'EXIT') {
            if (this.selectedSoldier.isVehicle && this.selectedSoldier.passengers.length > 0) {
                const v = this.selectedSoldier;
                const spots = [{x: v.x - 1, y: v.y}, {x: v.x + 2, y: v.y}, {x: v.x, y: v.y - 1}, {x: v.x + 1, y: v.y - 1}, {x: v.x, y: v.y + 1}, {x: v.x + 1, y: v.y + 1}];
                let targetSpot = null;
                for (let spot of spots) {
                    if (spot.x === x && spot.y === y) {
                        const t = this.map.getTile(spot.x, spot.y);
                        if (t && t.passable && !this.map.getSoldierAt(spot.x, spot.y)) { targetSpot = spot; break; }
                    }
                }
                if (!targetSpot) {
                    for (let spot of spots) {
                        const t = this.map.getTile(spot.x, spot.y);
                        if (t && t.passable && !this.map.getSoldierAt(spot.x, spot.y)) { targetSpot = spot; break; }
                    }
                }
                if (targetSpot) {
                    const p = v.passengers.pop();
                    p.x = targetSpot.x; p.y = targetSpot.y; p.isDead = false;
                    this.map.addSoldier(p);
                    this._updateMorale();
                    this._updateVisibility(); this.onMessage('Высадка'); this.actionMode = 'MOVE'; this.onStateChange(); this.render(); return;
                }
                this.onMessage('Нет места');
            }
            return;
        }

        if (this.actionMode === 'MOVE') {
            if (!tile || !tile.passable) return;
            if (this.map.getSoldierAt(x, y)) return;
            if (this.selectedSoldier.isVehicle) {
                const nextTile = this.map.getTile(x + 1, y);
                if (!nextTile || !nextTile.passable || this.map.getSoldierAt(x + 1, y)) return;
            }
            const dist = this._dist(this.selectedSoldier.x, this.selectedSoldier.y, x, y);
            let maxMove = this.selectedSoldier.movePointsLeft;
            if (tile.type.startsWith('ROAD') && !this.selectedSoldier.roadBonusUsed) maxMove += this.selectedSoldier.isVehicle ? 2 : 1;
            if (dist > maxMove) { this.onMessage(`Осталось шагов: ${this.selectedSoldier.movePointsLeft}`); return; }
            this.selectedSoldier.movePointsLeft -= dist;
            if (tile.type.startsWith('ROAD') && !this.selectedSoldier.roadBonusUsed) {
                this.selectedSoldier.roadBonusUsed = true;
                this.selectedSoldier.movePointsLeft += this.selectedSoldier.isVehicle ? 2 : 1;
                this.onMessage('Бонус дороги');
            }
            this.selectedSoldier.x = x; this.selectedSoldier.y = y;
            this._updateMorale();
            this._checkMelee(); this._updateVisibility(); this.onStateChange(); this.render(); return;
        }

        if (this.actionMode === 'SHOOT') {
            if (!clicked || clicked.team !== this.enemyTeam) {
                if (this.selectedSoldier.weaponType === 'RPG7' && tile) {
                    if (this.selectedSoldier.shotsLeft <= 0) { this.onMessage('Нет выстрелов'); return; }
                    const dist = this._dist(this.selectedSoldier.x, this.selectedSoldier.y, x, y);
                    if (dist > WEAPONS.RPG7.range) { this.onMessage('Далеко'); return; }
                    this._executeRPGShot(this.selectedSoldier, x, y);
                    this.selectedSoldier.shotsLeft--; this.actionMode = 'MOVE'; this.onStateChange(); this.render(); return;
                }
                return;
            }
            if (!this.visibleEnemies.has(clicked.id)) { this.onMessage('Не видно'); return; }
            if (this.selectedSoldier.shotsLeft <= 0) { this.onMessage('Нет выстрелов'); return; }
            const dist = this._dist(this.selectedSoldier.x, this.selectedSoldier.y, x, y);
            if (this.selectedSoldier.weaponType === 'RPG7') {
                if (dist > WEAPONS.RPG7.range) { this.onMessage('Далеко'); return; }
                this._executeRPGShot(this.selectedSoldier, x, y);
            } else if (this.selectedSoldier.isVehicle) {
                if (dist > BTR_STATS.range) { this.onMessage('Далеко'); return; }
                this._resolveBtrShot(this.selectedSoldier, clicked);
            } else {
                const weapon = WEAPONS[this.selectedSoldier.weaponType];
                if (dist > weapon.range) { this.onMessage('Далеко'); return; }
                this._resolveShot(this.selectedSoldier, clicked, weapon, dist);
            }
            this.selectedSoldier.shotsLeft--; this.actionMode = 'MOVE'; this.onStateChange(); this.render(); return;
        }

        if (this.actionMode === 'HEAL') {
            if (!clicked || clicked.team !== this.playerTeam || clicked.isTower) return;
            const medic = this.selectedSoldier;
            if (medic.classType !== 'MEDIC' || !medic.hasMedicCharge) return;
            if (this._dist(medic.x, medic.y, x, y) > 3) return;
            clicked.hp = clicked.maxHp; medic.hasMedicCharge = false;
            this.actionMode = 'MOVE'; this.onMessage('Вылечен'); this.onStateChange(); this.render(); return;
        }

        if (this.actionMode === 'BINOCULAR') {
            const scout = this.selectedSoldier;
            if (scout.classType !== 'SCOUT' || scout.binocularUses <= 0) return;
            if (this._dist(scout.x, scout.y, x, y) > 4) return;
            for (let dx = -4; dx <= 4; dx++) for (let dy = -4; dy <= 4; dy++) this.tempVisibleTiles.set(`${x + dx},${y + dy}`, 2);
            scout.binocularUses--; this.actionMode = 'MOVE';
            this.onMessage('Разведано'); this._updateVisibility(); this.onStateChange(); this.render(); return;
        }
    },

    _enterVehicle(soldier, vehicle) {
        if (soldier.isVehicle) { this.onMessage('Только пехота'); return; }
        const dist1 = this._dist(soldier.x, soldier.y, vehicle.x, vehicle.y);
        const dist2 = this._dist(soldier.x, soldier.y, vehicle.x + 1, vehicle.y);
        if (Math.min(dist1, dist2) > 1) { this.onMessage('Далеко'); return; }
        soldier.isDead = true; vehicle.passengers.push(soldier);
        this.selectedSoldier = vehicle; this.onSoldierSelected(vehicle);
        this.actionMode = 'MOVE'; this._cleanupDead(); this.onMessage('Посадка'); this.onStateChange(); this.render();
    }
});
