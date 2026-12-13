class Game {
    constructor(canvas, mapData, playerTeam, teamSize) {
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d');

        this.canvas.width = mapData.width * CONFIG.TILE_SIZE;
        this.canvas.height = mapData.height * CONFIG.TILE_SIZE;
        this.canvas.style.width = this.canvas.width + 'px';
        this.canvas.style.height = this.canvas.height + 'px';
        this.canvas.style.display = 'block';

        this.zoom = 1.0;
        this.cameraX = 0;
        this.cameraY = 0;
        this.isDragging = false;
        this.lastMouseX = 0;
        this.lastMouseY = 0;
        this.keys = { w: false, a: false, s: false, d: false };

        this.map = mapData;
        this.playerTeam = playerTeam;
        this.enemyTeam = playerTeam === 'LAZAR' ? 'CERBER' : 'LAZAR';
        this.teamSize = teamSize;

        this.turn = 1;
        this.phase = 'PLAYER';
        this.selectedSoldier = null;
        this.actionMode = 'MOVE';
        this.visibleEnemies = new Set();
        this.hover = { x: -1, y: -1 };
        this.tempVisibleTiles = new Map();

        this.effects = [];
        this.burningWrecks = [];
        this.wrecks = [];

        this.currentAmbient = Assets.playRandomMenuMusic();

        this.onStateChange = () => {};
        this.onSoldierSelected = () => {};
        this.onMessage = () => {};

        this._bindInput();
        this._bindKeyboard();
        this._updateMorale();
        this._updateVisibility();

        this._lastUpdateTime = performance.now();
        this._animationFrame = requestAnimationFrame((t) => this._update(t));
    }

    _updateMorale() {
        ['LAZAR', 'CERBER'].forEach(team => {
            const hasCommander = this.map.soldiers.some(s =>
                s.team === team && s.classType === 'COMMANDER' && !s.isDead
            );
            this.map.soldiers.forEach(s => {
                if (s.team === team && !s.isVehicle) s.applyMorale(hasCommander);
            });
        });
    }

    destroy() {
        if (this.currentAmbient) this.currentAmbient.pause();
        window.currentGameInstance = null;
        cancelAnimationFrame(this._animationFrame);
        window.removeEventListener('keydown', this._onKeyDown);
        window.removeEventListener('keyup', this._onKeyUp);
    }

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
    }

    _update(time) {
        const dt = (time - this._lastUpdateTime) / 1000;
        this._lastUpdateTime = time;

        const speed = 300;
        let dx = 0, dy = 0;
        if (this.keys.w) dy -= speed * dt;
        if (this.keys.s) dy += speed * dt;
        if (this.keys.a) dx -= speed * dt;
        if (this.keys.d) dx += speed * dt;

        if (dx !== 0 || dy !== 0) {
            this.cameraX += dx / this.zoom;
            this.cameraY += dy / this.zoom;
            this._clampCamera();
        }

        let needsRender = dx !== 0 || dy !== 0;

        for (let i = this.effects.length - 1; i >= 0; i--) {
            const fx = this.effects[i];
            fx.update();
            if (fx.life <= 0) {
                this.effects.splice(i, 1);
            }
            needsRender = true;
        }

        for (let i = this.burningWrecks.length - 1; i >= 0; i--) {
            const fx = this.burningWrecks[i];
            fx.fire.update();
            fx.smoke.update();

            fx.timer -= dt;
            if (fx.timer <= 0) {
                this.burningWrecks.splice(i, 1);
            }
            needsRender = true;
        }

        if (needsRender) {
            this.render();
        }

        this._animationFrame = requestAnimationFrame((t) => this._update(t));
    }

    resetCamera() {
        this.zoom = 1.0;
        this.cameraX = 0;
        this.cameraY = 0;
        this._clampCamera();
        this.render();
    }

    setActionMode(mode) {
        if (!this.selectedSoldier || this.phase !== 'PLAYER') return;
        this.actionMode = mode;
        this.onStateChange();
        this.render();
    }

    endPlayerTurn() {
        if (this.phase !== 'PLAYER') return;
        this.phase = 'ENEMY';
        this.selectedSoldier = null;
        this.actionMode = 'MOVE';
        this.onStateChange();
        this.render();
        setTimeout(() => this._runEnemyAI(), 400);
    }

    _startPlayerTurn() {
        this.turn++;
        this.phase = 'PLAYER';
        this.selectedSoldier = null;
        this.actionMode = 'MOVE';
        this.map.soldiers.forEach(s => {
            if (s.team === this.playerTeam) s.resetTurnActions();
        });
        this._updateMorale();

        for (const [key, turns] of this.tempVisibleTiles.entries()) {
            const left = turns - 1;
            if (left <= 0) this.tempVisibleTiles.delete(key);
            else this.tempVisibleTiles.set(key, left);
        }
        this._updateVisibility();
        this.onStateChange();
        this.render();
    }

    _runEnemyAI() {
        const enemies = this.map.soldiers.filter(s => s.team === this.enemyTeam && !s.isDead);
        enemies.forEach(e => e.resetTurnActions());
        let i = 0;

        const step = () => {
            if (i >= enemies.length) {
                setTimeout(() => this._startPlayerTurn(), 300);
                return;
            }
            const e = enemies[i++];
            if (e.isDead) { step(); return; }
            this._enemyAct(e);
            this._updateVisibility();
            this.render();
            setTimeout(step, 350);
        };
        step();
    }

    _enemyAct(enemy) {
        const players = this.map.soldiers.filter(s => s.team === this.playerTeam && !s.isDead);
        if (players.length === 0) return;

        if (enemy.weaponType === 'RPG7') {
            const btrs = players.filter(p => p.isVehicle);
            const infantry = players.filter(p => !p.isVehicle);

            if (btrs.length > 0) {
                let nearestBtr = null, minDist = Infinity;
                btrs.forEach(btr => {
                    const d = this._dist(enemy.x, enemy.y, btr.x, btr.y);
                    if (d < minDist) { minDist = d; nearestBtr = btr; }
                });
                if (nearestBtr && minDist <= WEAPONS.RPG7.range && enemy.shotsLeft > 0) {
                    this._executeRPGShot(enemy, nearestBtr.x, nearestBtr.y);
                    enemy.shotsLeft--;
                    return;
                }
                if (nearestBtr) {
                    this._moveTowards(enemy, nearestBtr.x, nearestBtr.y, enemy.movePointsLeft);
                    return;
                }
            }

            if (infantry.length > 0) {
                const safeTile = this._findSafeTile(enemy, infantry);
                if (safeTile) {
                    this._moveTowards(enemy, safeTile.x, safeTile.y, enemy.movePointsLeft);
                    return;
                }
            }
        }

        if (enemy.classType === 'SCOUT' && enemy.binocularUses > 0) {
            let bestTarget = null, bestCount = 0;
            players.forEach(p => {
                const d = this._dist(enemy.x, enemy.y, p.x, p.y);
                if (d <= 4) {
                    const count = players.filter(pl => this._dist(p.x, p.y, pl.x, pl.y) <= 4).length;
                    if (count > bestCount) { bestCount = count; bestTarget = p; }
                }
            });

            if (bestTarget && bestCount >= 2) {
                for (let dx = -4; dx <= 4; dx++) {
                    for (let dy = -4; dy <= 4; dy++) {
                        this.tempVisibleTiles.set(`${bestTarget.x + dx},${bestTarget.y + dy}`, 2);
                    }
                }
                enemy.binocularUses--;
                this.onMessage('Враг использовал бинокль!');
                return;
            }
        }

        let nearest = null, nearestDist = Infinity;
        for (const p of players) {
            if (enemy.weaponType !== 'RPG7' && p.isVehicle) continue;

            const d = this._dist(enemy.x, enemy.y, p.x, p.y);
            if (d < nearestDist) { nearestDist = d; nearest = p; }
        }

        if (!nearest) return;

        if (enemy.isVehicle) {
            if (nearestDist <= BTR_STATS.range && enemy.shotsLeft > 0) {
                this._resolveBtrShot(enemy, nearest);
                enemy.shotsLeft--;
            } else {
                this._moveTowards(enemy, nearest.x, nearest.y, enemy.movePointsLeft);
            }
            return;
        }

        if (enemy.classType === 'MEDIC' && enemy.hasMedicCharge) {
            const woundedAlly = this.map.soldiers.find(s =>
                s.team === this.enemyTeam && !s.isDead && s.id !== enemy.id &&
                s.hp < s.maxHp && this._dist(enemy.x, enemy.y, s.x, s.y) <= 3
            );
            if (woundedAlly) {
                woundedAlly.hp = woundedAlly.maxHp;
                enemy.hasMedicCharge = false;
                return;
            }
        }

        const weapon = WEAPONS[enemy.weaponType];
        if (nearestDist <= weapon.range && enemy.shotsLeft > 0) {
            if (enemy.weaponType === 'RPG7') {
                this._executeRPGShot(enemy, nearest.x, nearest.y);
            } else {
                this._resolveShot(enemy, nearest, weapon, nearestDist);
            }
            enemy.shotsLeft--;
            return;
        }

        this._moveTowards(enemy, nearest.x, nearest.y, enemy.movePointsLeft);
    }

    _executeRPGShot(attacker, tx, ty) {
        Assets.playSound('SOUND_RPG', 0.6);
        this.effects.push(new Particle(tx, ty, 'explosion'));

        this.map.soldiers.forEach(s => {
            if (s.team !== attacker.team && this._dist(s.x, s.y, tx, ty) <= 4) {
                if (s.isVehicle) s.takeDamage(WEAPONS.RPG7.hpDmg, WEAPONS.RPG7.armorDmg);
                else s.takeDamage(Math.floor(WEAPONS.RPG7.hpDmg / 2), 0);
            }
        });
        this._cleanupDead(); this._checkWin();
    }

    _findSafeTile(enemy, infantry) {
        let bestTile = null, bestDist = -1;
        for (let dx = -2; dx <= 2; dx++) {
            for (let dy = -2; dy <= 2; dy++) {
                const tx = enemy.x + dx, ty = enemy.y + dy;
                const tile = this.map.getTile(tx, ty);
                if (!tile || !tile.passable) continue;
                if (this.map.getSoldierAt(tx, ty)) continue;

                let minDist = Infinity;
                infantry.forEach(p => {
                    const d = this._dist(tx, ty, p.x, p.y);
                    if (d < minDist) minDist = d;
                });

                if (minDist > bestDist) { bestDist = minDist; bestTile = {x: tx, y: ty}; }
            }
        }
        return bestTile;
    }

    _resolveBtrShot(attacker, target) {
        Assets.playSound('SOUND_BTR', 0.7);
        this.effects.push(new Particle(attacker.x, attacker.y, 'tracer', target.x, target.y));

        if (target.isVehicle) target.takeDamage(5, 15);
        else target.takeDamage(5, 99);
        this.onMessage(`БТР атакует!`);
        this._cleanupDead(); this._checkWin();
    }

    _moveTowards(soldier, tx, ty, maxSteps) {
        let steps = 0;
        while (steps < maxSteps) {
            const dx = Math.sign(tx - soldier.x);
            const dy = Math.sign(ty - soldier.y);
            const candidates = [
                { x: soldier.x + dx, y: soldier.y + dy },
                { x: soldier.x + dx, y: soldier.y },
                { x: soldier.x, y: soldier.y + dy }
            ];
            let moved = false;
            for (const c of candidates) {
                if (c.x === soldier.x && c.y === soldier.y) continue;
                const tile = this.map.getTile(c.x, c.y);
                if (!tile || !tile.passable) continue;

                let collision = false;
                if (soldier.isVehicle) {
                    const tile2 = this.map.getTile(c.x + 1, c.y);
                    if (!tile2 || !tile2.passable) collision = true;
                    if (this.map.getSoldierAt(c.x, c.y) || this.map.getSoldierAt(c.x + 1, c.y)) collision = true;
                } else {
                    if (this.map.getSoldierAt(c.x, c.y)) collision = true;
                }

                if (collision) {
                    const occupied = this.map.getSoldierAt(c.x, c.y);
                    if (occupied && occupied.team !== soldier.team) {
                        if (occupied.isVehicle) continue;
                        soldier.isDead = true; occupied.isDead = true;
                        this._cleanupDead(); return;
                    }
                    continue;
                }
                soldier.x = c.x; soldier.y = c.y; moved = true; steps++; break;
            }
            if (!moved) break;
        }
    }

    _bindInput() {
        const coords = (e) => {
            const rect = this.canvas.getBoundingClientRect();
            const worldX = (e.clientX - rect.left) / this.zoom + this.cameraX;
            const worldY = (e.clientY - rect.top) / this.zoom + this.cameraY;
            return { x: Math.floor(worldX / CONFIG.TILE_SIZE), y: Math.floor(worldY / CONFIG.TILE_SIZE) };
        };

        this.canvas.addEventListener('mousemove', (e) => {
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
            if (this.phase !== 'PLAYER') return;
            const { x, y } = coords(e);
            const clicked = this.map.getSoldierAt(x, y);
            if (clicked && clicked.team === this.enemyTeam && this.visibleEnemies.has(clicked.id)) {
                this.onSoldierSelected(clicked);
            }
        });

        window.addEventListener('mouseup', () => { this.isDragging = false; });

        this.canvas.addEventListener('wheel', (e) => {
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
    }

    _clampCamera() {
        const maxX = Math.max(0, (this.map.width * CONFIG.TILE_SIZE) - (this.canvas.width / this.zoom));
        const maxY = Math.max(0, (this.map.height * CONFIG.TILE_SIZE) - (this.canvas.height / this.zoom));
        this.cameraX = Math.max(0, Math.min(this.cameraX, maxX));
        this.cameraY = Math.max(0, Math.min(this.cameraY, maxY));
    }

    _handleLeftClick(x, y) {
        const clicked = this.map.getSoldierAt(x, y);
        const tile = this.map.getTile(x, y);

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
            if (!clicked || clicked.team !== this.playerTeam) return;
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
    }

    _enterVehicle(soldier, vehicle) {
        if (soldier.isVehicle) { this.onMessage('Только пехота'); return; }
        const dist1 = this._dist(soldier.x, soldier.y, vehicle.x, vehicle.y);
        const dist2 = this._dist(soldier.x, soldier.y, vehicle.x + 1, vehicle.y);
        if (Math.min(dist1, dist2) > 1) { this.onMessage('Далеко'); return; }
        soldier.isDead = true; vehicle.passengers.push(soldier);
        this.selectedSoldier = vehicle; this.onSoldierSelected(vehicle);
        this.actionMode = 'MOVE'; this._cleanupDead(); this.onMessage('Посадка'); this.onStateChange(); this.render();
    }

    _resolveShot(attacker, target, weapon, dist) {
        if (weapon.sound) Assets.playSound(weapon.sound, 0.6);
        this.effects.push(new Particle(attacker.x, attacker.y, 'tracer', target.x, target.y));

        const tile = this.map.getTile(target.x, target.y);
        let hits = 0;
        for (let i = 0; i < weapon.shots; i++) {
            let missChance = 0.1 + tile.evasion;
            if (attacker.weaponType === 'MOSIN' && dist <= 2) missChance += 0.3;
            if (Math.random() >= missChance) {
                if (target.isVehicle && attacker.weaponType !== 'RPG7') { this.onMessage('Броня'); continue; }
                target.takeDamage(weapon.hpDmg, weapon.armorDmg); hits++;
            }
        }
        if (hits > 0 && tile.type === 'FOREST' && target.team !== attacker.team) target.revealedTurn = this.turn;
        this.onMessage(`Попаданий: ${hits}/${weapon.shots}`);
        this._cleanupDead(); this._checkWin();
    }

    _checkMelee() {
        const groups = {};
        this.map.soldiers.forEach(s => { if (!s.isDead) { const k = `${s.x},${s.y}`; (groups[k] = groups[k] || []).push(s); } });
        let any = false;
        for (const arr of Object.values(groups)) {
            if (new Set(arr.map(s => s.team)).size > 1) { arr.forEach(s => s.isDead = true); any = true; }
        }
        if (any) { this.onMessage('Рукопашная!'); this._cleanupDead(); this._checkWin(); }
    }

    _cleanupDead() {
        this.map.soldiers.forEach(s => {
            if (s.isVehicle && s.isDead) {
                if (s.passengers.length > 0) {
                    this.onMessage('БТР уничтожен! Экипаж погиб.');
                    s.passengers.forEach(p => p.isDead = true);
                    s.passengers = [];
                }

                this.wrecks.push({ x: s.x, y: s.y, team: s.team });

                this.effects.push(new Particle(s.x, s.y, 'explosion'));
                this.effects.push(new Particle(s.x + 1, s.y, 'explosion'));

                this.burningWrecks.push({
                    x: s.x, y: s.y,
                    fire: new Particle(s.x, s.y, 'fire'),
                    smoke: new Particle(s.x + 0.5, s.y, 'smoke'),
                    timer: 60.0
                });
                this.burningWrecks.push({
                    x: s.x + 1, y: s.y,
                    fire: new Particle(s.x + 1, s.y, 'fire'),
                    smoke: new Particle(s.x + 1.5, s.y, 'smoke'),
                    timer: 60.0
                });
            }
        });
        this.map.soldiers = this.map.soldiers.filter(s => !s.isDead);
        if (this.selectedSoldier && this.selectedSoldier.isDead) { this.selectedSoldier = null; this.onSoldierSelected(null); }
        this._updateMorale();
    }

    _checkWin() {
        if (this.phase === 'GAME_OVER') return;
        const alive = {
            player: this.map.soldiers.some(s => s.team === this.playerTeam),
            enemy:  this.map.soldiers.some(s => s.team === this.enemyTeam),
        };
        if (!alive.player && !alive.enemy) return;
        if (!alive.player) { this.phase = 'GAME_OVER'; this.onMessage('Поражение'); setTimeout(() => window.currentUI.showGameOver(false), 500); }
        else if (!alive.enemy) { this.phase = 'GAME_OVER'; this.onMessage('Победа!'); setTimeout(() => window.currentUI.showGameOver(true), 500); }
        this.onStateChange();
    }

    _updateVisibility() {
        this.visibleEnemies.clear();
        const players = this.map.soldiers.filter(s => s.team === this.playerTeam && !s.isDead);
        players.forEach(ps => {
            const points = ps.isVehicle ? [{x: ps.x, y: ps.y}, {x: ps.x + 1, y: ps.y}] : [{x: ps.x, y: ps.y}];
            points.forEach(pt => {
                this.map.soldiers.filter(s => s.team === this.enemyTeam && !s.isDead).forEach(es => {
                    const dist = this._dist(pt.x, pt.y, es.x, es.y);
                    let visRange = ps.visibility;
                    const esTile = this.map.getTile(es.x, es.y);
                    if (esTile && esTile.type === 'FOREST' && es.revealedTurn === -1) visRange = Math.min(visRange, 2);
                    if (dist <= visRange) this.visibleEnemies.add(es.id);
                });
            });
        });
        for (const es of this.map.soldiers.filter(s => s.team === this.enemyTeam && !s.isDead)) {
            if (this.tempVisibleTiles.has(`${es.x},${es.y}`)) this.visibleEnemies.add(es.id);
        }
        this.map.soldiers.forEach(s => { if (s.team === this.enemyTeam && s.revealedTurn !== -1 && !this.visibleEnemies.has(s.id)) s.revealedTurn = -1; });
    }

    _isVisible(x, y) {
        for (const ps of this.map.soldiers.filter(s => s.team === this.playerTeam && !s.isDead)) {
            const points = ps.isVehicle ? [{x: ps.x, y: ps.y}, {x: ps.x + 1, y: ps.y}] : [{x: ps.x, y: ps.y}];
            for (let pt of points) if (this._dist(pt.x, pt.y, x, y) <= ps.visibility) return true;
        }
        return this.tempVisibleTiles.has(`${x},${y}`);
    }

    _dist(x1, y1, x2, y2) { return Math.max(Math.abs(x1 - x2), Math.abs(y1 - y2)); }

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
                const spriteKey = TILE_TYPES[tile.type].sprite;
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
        if (this.selectedSoldier && this.actionMode !== 'MOVE') {
            const s = this.selectedSoldier;
            let radius = 3;
            let color = 'rgba(255, 255, 80, 0.15)';
            if (this.actionMode === 'SHOOT') {
                radius = s.isVehicle ? BTR_STATS.range : (s.weaponType === 'RPG7' ? 5 : WEAPONS[s.weaponType].range);
                color = 'rgba(255, 80, 80, 0.15)';
            } else if (this.actionMode === 'HEAL') { radius = 3; color = 'rgba(80, 180, 255, 0.15)'; }
            else if (this.actionMode === 'BINOCULAR') { radius = 4; color = 'rgba(255, 255, 80, 0.15)'; }
            else if (this.actionMode === 'ENTER' || this.actionMode === 'EXIT') { radius = 2; color = 'rgba(150, 150, 255, 0.2)'; }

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
            ctx.fillStyle = '#0a0a0a';
            ctx.fillRect(w.x * ts, w.y * ts, ts * 2, ts);
            ctx.strokeStyle = '#222';
            ctx.lineWidth = 2;
            ctx.strokeRect(w.x * ts + 1, w.y * ts + 1, ts * 2 - 2, ts - 2);
            ctx.fillStyle = '#111';
            ctx.fillRect(w.x * ts + ts/2 - 2, w.y * ts + 4, 4, ts - 8);
            ctx.fillRect(w.x * ts + ts + ts/2 - 2, w.y * ts + 4, 4, ts - 8);
        });

        // 5. Юниты
        this.map.soldiers.forEach(s => {
            if (s.team === this.playerTeam || this.visibleEnemies.has(s.id)) {
                let spriteKey;
                if (s.isVehicle) {
                    spriteKey = s.team === 'LAZAR' ? 'BTR_LAZAR' : 'BTR_CERBER';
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

        // 9. Сетка
        ctx.strokeStyle = CONFIG.GRID_COLOR;
        ctx.beginPath();
        for (let x = 0; x <= this.map.width; x++) { ctx.moveTo(x * ts + 0.5, 0); ctx.lineTo(x * ts + 0.5, this.map.height * ts); }
        for (let y = 0; y <= this.map.height; y++) { ctx.moveTo(0, y * ts + 0.5); ctx.lineTo(this.map.width * ts, y * ts + 0.5); }
        ctx.stroke();

        // 10. Выделение
        if (this.selectedSoldier) {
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
    }
}