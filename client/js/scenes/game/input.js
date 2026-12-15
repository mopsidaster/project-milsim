// Управление камерой и ввод в пошаговом режиме.

Object.assign(Game.prototype, {

    _bindKeyboard() {
        this._onKeyDown = (e) => {
            const modal = document.getElementById('modal-overlay');
            if (modal && modal.classList.contains('active')) return;
            const active = document.activeElement;
            if (active && ['INPUT', 'TEXTAREA', 'SELECT'].includes(active.tagName)) return;
            if (e.key === 'w' || e.key === 'W' || e.key === 'ArrowUp') this.keys.w = true;
            if (e.key === 's' || e.key === 'S' || e.key === 'ArrowDown') this.keys.s = true;
            if (e.key === 'a' || e.key === 'A' || e.key === 'ArrowLeft') this.keys.a = true;
            if (e.key === 'd' || e.key === 'D' || e.key === 'ArrowRight') this.keys.d = true;

            if (e.key === 'Escape') {
                if (this.isRtt) {
                    if ((this.selectedUnits && this.selectedUnits.length) || this.selectedSoldier) {
                        this.selectedUnits = [];
                        this.selectedSoldier = null;
                        this.onSoldierSelected(null);
                        this.onStateChange();
                        this.render();
                    }
                } else if (this.phase === 'PLAYER' && this.selectedSoldier) {
                    this.selectedSoldier = null;
                    this.actionMode = 'MOVE';
                    this.onSoldierSelected(null);
                    this.onStateChange();
                    this.render();
                }
                return;
            }

            if (!this.isRtt && this.phase === 'PLAYER' && (e.key === 'Enter' || e.code === 'Space')) {
                if (active && active.tagName === 'BUTTON') return;
                e.preventDefault();
                this.endPlayerTurn();
            }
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

        // Действия, которым нужна цель, обрабатываем до переключения юнитов.
        if (this.selectedSoldier && this.actionMode === 'HEAL') {
            this._handleHeal(this.selectedSoldier, clicked, x, y);
            return;
        }

        if (this.selectedSoldier && this.actionMode === 'ENTER') {
            if (clicked && clicked.isVehicle && clicked.team === this.playerTeam) {
                this._enterVehicle(this.selectedSoldier, clicked);
            } else {
                this.onMessage('Выберите союзную технику');
            }
            return;
        }

        if (this.selectedSoldier && this.actionMode === 'EXIT') {
            this._handleExit(this.selectedSoldier, x, y);
            return;
        }

        if (this.selectedSoldier && this.actionMode === 'BINOCULAR') {
            this._handleBinocular(this.selectedSoldier, x, y);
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

        // Клик по союзному юниту (включая технику) только переключает выделение.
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
                if (dist > this._vehicleStats(this.selectedSoldier).range) { this.onMessage('Далеко'); return; }
                this._resolveVehicleShot(this.selectedSoldier, clicked);
            } else {
                const weapon = WEAPONS[this.selectedSoldier.weaponType];
                if (dist > weapon.range) { this.onMessage('Далеко'); return; }
                this._resolveShot(this.selectedSoldier, clicked, weapon, dist);
            }
            this.selectedSoldier.shotsLeft--; this.actionMode = 'MOVE'; this.onStateChange(); this.render(); return;
        }

    },

    _handleHeal(medic, target, x, y) {
        if (!target || target.team !== this.playerTeam || target.isTower) {
            this.onMessage('Выберите союзника');
            return;
        }
        if (medic.classType !== 'MEDIC' || !medic.hasMedicCharge) {
            this.actionMode = 'MOVE';
            this.onStateChange();
            this.render();
            return;
        }
        if (this._dist(medic.x, medic.y, x, y) > 3) {
            this.onMessage('Далеко');
            return;
        }
        if (target.hp >= target.maxHp) {
            this.onMessage('Цель не ранена');
            return;
        }
        target.hp = target.maxHp;
        medic.hasMedicCharge = false;
        this.actionMode = 'MOVE';
        this.onMessage('Вылечен');
        this.onStateChange();
        this.render();
    },

    _handleExit(vehicle, x, y) {
        if (!vehicle.isVehicle || vehicle.passengers.length === 0) return;
        const spots = [
            { x: vehicle.x - 1, y: vehicle.y },
            { x: vehicle.x + 2, y: vehicle.y },
            { x: vehicle.x, y: vehicle.y - 1 },
            { x: vehicle.x + 1, y: vehicle.y - 1 },
            { x: vehicle.x, y: vehicle.y + 1 },
            { x: vehicle.x + 1, y: vehicle.y + 1 }
        ];
        let targetSpot = null;
        for (const spot of spots) {
            if (spot.x === x && spot.y === y) {
                const t = this.map.getTile(spot.x, spot.y);
                if (t && t.passable && !this.map.getSoldierAt(spot.x, spot.y)) { targetSpot = spot; break; }
            }
        }
        if (!targetSpot) {
            for (const spot of spots) {
                const t = this.map.getTile(spot.x, spot.y);
                if (t && t.passable && !this.map.getSoldierAt(spot.x, spot.y)) { targetSpot = spot; break; }
            }
        }
        if (!targetSpot) {
            this.onMessage('Нет места');
            return;
        }
        const p = vehicle.passengers.pop();
        p.x = targetSpot.x;
        p.y = targetSpot.y;
        p.isDead = false;
        p.isPassenger = false;
        this.map.addSoldier(p);
        this._updateMorale();
        this._updateVisibility();
        this.onMessage('Высадка');
        this.actionMode = 'MOVE';
        this.onStateChange();
        this.render();
    },

    _handleBinocular(scout, x, y) {
        if (scout.classType !== 'SCOUT' || scout.binocularUses <= 0) return;
        if (this._dist(scout.x, scout.y, x, y) > 4) {
            this.onMessage('Далеко');
            return;
        }
        for (let dx = -4; dx <= 4; dx++) {
            for (let dy = -4; dy <= 4; dy++) {
                this.tempVisibleTiles.set(`${x + dx},${y + dy}`, 2);
            }
        }
        scout.binocularUses--;
        this.actionMode = 'MOVE';
        this.onMessage('Разведано');
        this._updateVisibility();
        this.onStateChange();
        this.render();
    },

    _enterVehicle(soldier, vehicle) {
        if (soldier.isVehicle) { this.onMessage('Только пехота'); return; }
        if (Number.isFinite(vehicle.capacity) && vehicle.passengers.length >= vehicle.capacity) {
            this.onMessage('В технике нет мест');
            return;
        }
        const dist1 = this._dist(soldier.x, soldier.y, vehicle.x, vehicle.y);
        const dist2 = this._dist(soldier.x, soldier.y, vehicle.x + 1, vehicle.y);
        if (Math.min(dist1, dist2) > 1) { this.onMessage('Далеко'); return; }
        soldier.isDead = true; soldier.isPassenger = true; vehicle.passengers.push(soldier);
        this.selectedSoldier = vehicle; this.onSoldierSelected(vehicle);
        this.actionMode = 'MOVE'; this._cleanupDead(); this.onMessage('Посадка'); this.onStateChange(); this.render();
    }
});
