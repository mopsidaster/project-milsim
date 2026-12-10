class Game {
    constructor(canvas, mapData, playerTeam) {
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d');
        this.canvas.width = SCREEN_WIDTH;
        this.canvas.height = SCREEN_HEIGHT;
        this.canvas.style.width = SCREEN_WIDTH + 'px';
        this.canvas.style.height = SCREEN_HEIGHT + 'px';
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

        this.turn = 1;
        this.phase = 'PLAYER';
        this.selectedSoldier = null;
        this.actionMode = 'MOVE';
        this.visibleEnemies = new Set();
        this.hover = { x: -1, y: -1 };
        this.tempVisibleTiles = new Map();

        this.currentAmbient = Assets.playRandomMenuMusic();

        this.onStateChange = () => {};
        this.onSoldierSelected = () => {};
        this.onMessage = () => {};

        this._bindInput();
        this._bindKeyboard();
        this._updateVisibility();

        this._lastUpdateTime = performance.now();
        this._animationFrame = requestAnimationFrame((t) => this._update(t));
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

        let nearest = null, nearestDist = Infinity;
        for (const p of players) {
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
                Assets.playSound('SOUND_RPG', 0.6);
                this.map.soldiers.forEach(s => {
                    if (s.team === this.playerTeam && this._dist(s.x, s.y, nearest.x, nearest.y) <= 4) {
                        if (s.isVehicle) s.takeDamage(WEAPONS.RPG7.hpDmg, WEAPONS.RPG7.armorDmg);
                        else s.takeDamage(Math.floor(WEAPONS.RPG7.hpDmg / 2), 0);
                    }
                });
                enemy.shotsLeft--;
                this._cleanupDead(); this._checkWin();
            } else {
                this._resolveShot(enemy, nearest, weapon, nearestDist);
                enemy.shotsLeft--;
            }
            return;
        }

        this._moveTowards(enemy, nearest.x, nearest.y, enemy.movePointsLeft);
    }

    _resolveBtrShot(attacker, target) {
        Assets.playSound('SOUND_BTR', 0.7);

        if (target.isVehicle) {
            target.takeDamage(5, 15);
            this.onMessage(`БТР нанёс 15 урона по броне!`);
        } else {
            target.takeDamage(5, 99);
            this.onMessage(`БТР уничтожил пехоту!`);
        }
        this._cleanupDead();
        this._checkWin();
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
            if (x !== this.hover.x || y !== this.hover.y) {
                this.hover = { x, y };
                this.render();
            }
        });

        this.canvas.addEventListener('mousedown', (e) => {
            if (e.button === 1 || (e.button === 0 && e.shiftKey)) {
                this.isDragging = true;
                this.lastMouseX = e.clientX;
                this.lastMouseY = e.clientY;
                return;
            }
            if (this.phase !== 'PLAYER') return;
            const { x, y } = coords(e);
            if (e.button === 0) this._handleLeftClick(x, y);
            else if (e.button === 2) {
                this.selectedSoldier = null; this.actionMode = 'MOVE';
                this.onSoldierSelected(null); this.onStateChange(); this.render();
            }
        });

        // === ДВОЙНОЙ КЛИК: БЫСТРЫЙ ПРОСМОТР ИНФОРМАЦИИ ===
        this.canvas.addEventListener('dblclick', (e) => {
            if (this.phase !== 'PLAYER') return;
            const { x, y } = coords(e);
            const clicked = this.map.getSoldierAt(x, y);

            if (clicked) {
                // Если двойной клик по врагу — показываем его характеристики, но не выбираем как активного
                if (clicked.team === this.enemyTeam && this.visibleEnemies.has(clicked.id)) {
                    this.onSoldierSelected(clicked); // Показывает инфу в панели
                }
                // Если двойной клик по своему БТР — выбираем его
                else if (clicked.team === this.playerTeam && clicked.isVehicle) {
                    this.selectedSoldier = clicked;
                    this.actionMode = 'MOVE';
                    this.onSoldierSelected(clicked);
                    this.onStateChange();
                    this.render();
                }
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

            this._clampCamera();
            this.render();
        }, { passive: false });
    }

    _clampCamera() {
        const maxX = Math.max(0, SCREEN_WIDTH - (this.canvas.width / this.zoom));
        const maxY = Math.max(0, SCREEN_HEIGHT - (this.canvas.height / this.zoom));
        this.cameraX = Math.max(0, Math.min(this.cameraX, maxX));
        this.cameraY = Math.max(0, Math.min(this.cameraY, maxY));
    }

    _handleLeftClick(x, y) {
        const clicked = this.map.getSoldierAt(x, y);
        const tile = this.map.getTile(x, y);

        // === 1. ПРИОРИТЕТ: ПОСАДКА В БТР ===
        if (this.selectedSoldier && !this.selectedSoldier.isVehicle &&
            clicked && clicked.isVehicle && clicked.team === this.playerTeam) {
            this._enterVehicle(this.selectedSoldier, clicked);
            return;
        }

        // === 2. ВЫБОР СВОЕГО ЮНИТА ===
        if (clicked && clicked.team === this.playerTeam) {
            if (this.selectedSoldier === clicked) return; // Уже выбран
            this.selectedSoldier = clicked;
            this.actionMode = 'MOVE';
            this.onSoldierSelected(clicked);
            this.onStateChange();
            this.render();
            return; // Выходим, чтобы не сработало движение
        }

        // Если ничего не выбрано, а кликнули на врага — показываем инфу о нём
        if (!this.selectedSoldier) {
            if (clicked && clicked.team === this.enemyTeam && this.visibleEnemies.has(clicked.id)) {
                this.onSoldierSelected(clicked);
            }
            return;
        }

        // === 3. ДЕЙСТВИЯ С ВЫБРАННЫМ ЮНИТОМ ===
        if (this.actionMode === 'ENTER') {
            if (clicked && clicked.isVehicle && clicked.team === this.playerTeam) {
                this._enterVehicle(this.selectedSoldier, clicked);
            } else {
                this.onMessage('Выберите союзный БТР для посадки');
            }
            return;
        }

        if (this.actionMode === 'EXIT') {
            if (this.selectedSoldier.isVehicle && this.selectedSoldier.passengers.length > 0) {
                const v = this.selectedSoldier;
                const spots = [
                    {x: v.x - 1, y: v.y}, {x: v.x + 2, y: v.y},
                    {x: v.x, y: v.y - 1}, {x: v.x + 1, y: v.y - 1},
                    {x: v.x, y: v.y + 1}, {x: v.x + 1, y: v.y + 1}
                ];
                let targetSpot = null;
                for (let spot of spots) {
                    if (spot.x === x && spot.y === y) {
                        const t = this.map.getTile(spot.x, spot.y);
                        if (t && t.passable && !this.map.getSoldierAt(spot.x, spot.y)) {
                            targetSpot = spot; break;
                        }
                    }
                }
                if (!targetSpot) {
                    for (let spot of spots) {
                        const t = this.map.getTile(spot.x, spot.y);
                        if (t && t.passable && !this.map.getSoldierAt(spot.x, spot.y)) {
                            targetSpot = spot; break;
                        }
                    }
                }
                if (targetSpot) {
                    const p = v.passengers.pop();
                    p.x = targetSpot.x; p.y = targetSpot.y; p.isDead = false;
                    this.map.addSoldier(p);
                    this._updateVisibility();
                    this.onMessage('Пассажир высажен');
                    this.actionMode = 'MOVE';
                    this.onStateChange(); this.render(); return;
                }
                this.onMessage('Нет места для высадки');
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

            if (tile.type === 'ROAD' && !this.selectedSoldier.roadBonusUsed) {
                maxMove += this.selectedSoldier.isVehicle ? 2 : 1;
            }

            if (dist > maxMove) { this.onMessage(`Осталось шагов: ${this.selectedSoldier.movePointsLeft}`); return; }

            this.selectedSoldier.movePointsLeft -= dist;

            if (tile.type === 'ROAD' && !this.selectedSoldier.roadBonusUsed) {
                this.selectedSoldier.roadBonusUsed = true;
                this.selectedSoldier.movePointsLeft += this.selectedSoldier.isVehicle ? 2 : 1;
                this.onMessage(`Дорога: +${this.selectedSoldier.isVehicle ? 2 : 1} хода!`);
            }

            this.selectedSoldier.x = x; this.selectedSoldier.y = y;
            this._checkMelee(); this._updateVisibility(); this.onStateChange(); this.render(); return;
        }

        if (this.actionMode === 'SHOOT') {
            if (!clicked || clicked.team !== this.enemyTeam) return;
            if (!this.visibleEnemies.has(clicked.id)) { this.onMessage('Вы не видите эту цель'); return; }
            if (this.selectedSoldier.shotsLeft <= 0) { this.onMessage('Выстрелы на этот ход закончились'); return; }
            const dist = this._dist(this.selectedSoldier.x, this.selectedSoldier.y, x, y);

            if (this.selectedSoldier.weaponType === 'RPG7') {
                if (dist > WEAPONS.RPG7.range) { this.onMessage('Слишком далеко'); return; }
                Assets.playSound('SOUND_RPG', 0.8);
                this.map.soldiers.forEach(s => {
                    if (s.team === this.enemyTeam && this._dist(s.x, s.y, x, y) <= 4) {
                        if (s.isVehicle) s.takeDamage(WEAPONS.RPG7.hpDmg, WEAPONS.RPG7.armorDmg);
                        else s.takeDamage(Math.floor(WEAPONS.RPG7.hpDmg / 2), 0);
                    }
                });
                this.onMessage('РПГ-7 взрыв!');
                this.selectedSoldier.shotsLeft--;
                this.actionMode = 'MOVE';
                this.onStateChange();
                this._cleanupDead(); this._checkWin(); this.render(); return;
            } else if (this.selectedSoldier.isVehicle) {
                if (dist > BTR_STATS.range) { this.onMessage('Слишком далеко'); return; }
                this._resolveBtrShot(this.selectedSoldier, clicked);
                this.selectedSoldier.shotsLeft--;
                this.actionMode = 'MOVE';
                this.onStateChange();
                this.render(); return;
            } else {
                const weapon = WEAPONS[this.selectedSoldier.weaponType];
                if (dist > weapon.range) { this.onMessage(`Слишком далеко (макс ${weapon.range})`); return; }
                this._resolveShot(this.selectedSoldier, clicked, weapon, dist);
                this.selectedSoldier.shotsLeft--;
                this.actionMode = 'MOVE';
                this.onStateChange();
                this.render(); return;
            }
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
            for (let dx = -4; dx <= 4; dx++) {
                for (let dy = -4; dy <= 4; dy++) this.tempVisibleTiles.set(`${x + dx},${y + dy}`, 2);
            }
            scout.binocularUses--; this.actionMode = 'MOVE';
            this.onMessage(`Область разведана`); this._updateVisibility(); this.onStateChange(); this.render(); return;
        }
    }

    _enterVehicle(soldier, vehicle) {
        if (soldier.isVehicle) {
            this.onMessage('В БТР можно сажать только пехоту');
            return;
        }

        const dist1 = this._dist(soldier.x, soldier.y, vehicle.x, vehicle.y);
        const dist2 = this._dist(soldier.x, soldier.y, vehicle.x + 1, vehicle.y);
        const minDist = Math.min(dist1, dist2);

        if (minDist > 1) {
            this.onMessage('Слишком далеко для посадки. Подойдите ближе к БТР.');
            return;
        }

        soldier.isDead = true;
        vehicle.passengers.push(soldier);

        this.selectedSoldier = vehicle;
        this.onSoldierSelected(vehicle);
        this.actionMode = 'MOVE';
        this._cleanupDead();
        this.onMessage('Посадка выполнена');
        this.onStateChange(); this.render();
    }

    _resolveShot(attacker, target, weapon, dist) {
        if (weapon.sound) Assets.playSound(weapon.sound, 0.6);

        const tile = this.map.getTile(target.x, target.y);
        let hits = 0;
        for (let i = 0; i < weapon.shots; i++) {
            let missChance = 0.1 + tile.evasion;
            if (attacker.weaponType === 'MOSIN' && dist <= 2) missChance += 0.3;
            if (Math.random() >= missChance) {
                if (target.isVehicle && attacker.weaponType !== 'RPG7') {
                    this.onMessage('Пули не берут броню БТР!');
                    continue;
                }
                target.takeDamage(weapon.hpDmg, weapon.armorDmg);
                hits++;
            }
        }
        if (hits > 0 && tile.type === 'FOREST' && target.team !== attacker.team) target.revealedTurn = this.turn;
        this.onMessage(`Попаданий: ${hits}/${weapon.shots}`);
        this._cleanupDead(); this._checkWin();
    }

    _checkMelee() {
        const groups = {};
        this.map.soldiers.forEach(s => {
            if (s.isDead) return;
            const key = `${s.x},${s.y}`;
            (groups[key] = groups[key] || []).push(s);
        });
        let any = false;
        for (const arr of Object.values(groups)) {
            const teams = new Set(arr.map(s => s.team));
            if (teams.size > 1) { arr.forEach(s => s.isDead = true); any = true; }
        }
        if (any) { this.onMessage('Рукопашная!'); this._cleanupDead(); this._checkWin(); }
    }

    _cleanupDead() {
        this.map.soldiers.forEach(s => {
            if (s.isVehicle && s.isDead && s.passengers.length > 0) {
                this.onMessage('БТР уничтожен! Экипаж погиб.');
                s.passengers.forEach(p => p.isDead = true);
                s.passengers = [];
            }
        });
        this.map.soldiers = this.map.soldiers.filter(s => !s.isDead);
        if (this.selectedSoldier && this.selectedSoldier.isDead) {
            this.selectedSoldier = null; this.onSoldierSelected(null);
        }
    }

    _checkWin() {
        if (this.phase === 'GAME_OVER') return;

        const alive = {
            player: this.map.soldiers.some(s => s.team === this.playerTeam && !s.isDead),
            enemy:  this.map.soldiers.some(s => s.team === this.enemyTeam && !s.isDead),
        };

        if (!alive.player && !alive.enemy) return;

        if (!alive.player) {
            this.phase = 'GAME_OVER';
            this.onMessage('Вы проиграли');
            setTimeout(() => window.currentUI.showGameOver(false), 500);
        } else if (!alive.enemy) {
            this.phase = 'GAME_OVER';
            this.onMessage('Вы победили!');
            setTimeout(() => window.currentUI.showGameOver(true), 500);
        }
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
                    if (esTile && esTile.type === 'FOREST' && es.revealedTurn === -1) {
                        visRange = Math.min(visRange, 2);
                    }
                    if (dist <= visRange) this.visibleEnemies.add(es.id);
                });
            });
        });

        for (const es of this.map.soldiers.filter(s => s.team === this.enemyTeam && !s.isDead)) {
            if (this.tempVisibleTiles.has(`${es.x},${es.y}`)) this.visibleEnemies.add(es.id);
        }
        this.map.soldiers.forEach(s => {
            if (s.team === this.enemyTeam && s.revealedTurn !== -1 && !this.visibleEnemies.has(s.id)) s.revealedTurn = -1;
        });
    }

    _isVisible(x, y) {
        for (const ps of this.map.soldiers.filter(s => s.team === this.playerTeam && !s.isDead)) {
            const points = ps.isVehicle ? [{x: ps.x, y: ps.y}, {x: ps.x + 1, y: ps.y}] : [{x: ps.x, y: ps.y}];
            for (let pt of points) {
                if (this._dist(pt.x, pt.y, x, y) <= ps.visibility) return true;
            }
        }
        return this.tempVisibleTiles.has(`${x},${y}`);
    }

    _dist(x1, y1, x2, y2) {
        return Math.max(Math.abs(x1 - x2), Math.abs(y1 - y2));
    }

    render() {
        const ctx = this.ctx;
        const ts = CONFIG.TILE_SIZE;

        ctx.fillStyle = '#000';
        ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);

        ctx.save();
        ctx.scale(this.zoom, this.zoom);
        ctx.translate(-this.cameraX, -this.cameraY);

        // Тайлы
        for (let x = 0; x < this.map.width; x++) {
            for (let y = 0; y < this.map.height; y++) {
                const tile = this.map.tiles[x][y];
                const img = Assets.getImage(TILE_TYPES[tile.type].sprite);
                if (img) ctx.drawImage(img, x * ts, y * ts, ts, ts);
                else { ctx.fillStyle = tile.color; ctx.fillRect(x * ts, y * ts, ts, ts); }
            }
        }

        // Подсветка движения
        if (this.selectedSoldier && this.phase === 'PLAYER' && this.actionMode === 'MOVE') {
            const s = this.selectedSoldier;
            let maxM = s.movePointsLeft;
            ctx.fillStyle = 'rgba(150, 255, 150, 0.18)';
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
        }

        // Подсветка действий
        if (this.selectedSoldier && this.actionMode !== 'MOVE') {
            const s = this.selectedSoldier;
            let radius = 3;
            let color = 'rgba(255, 255, 80, 0.15)';

            if (this.actionMode === 'SHOOT') {
                radius = s.isVehicle ? BTR_STATS.range : (s.weaponType === 'RPG7' ? 5 : WEAPONS[s.weaponType].range);
                color = 'rgba(255, 80, 80, 0.15)';
            } else if (this.actionMode === 'HEAL') {
                radius = 3;
                color = 'rgba(80, 180, 255, 0.15)';
            } else if (this.actionMode === 'BINOCULAR') {
                radius = 4;
                color = 'rgba(255, 255, 80, 0.15)';
            } else if (this.actionMode === 'ENTER' || this.actionMode === 'EXIT') {
                radius = 2;
                color = 'rgba(150, 150, 255, 0.2)';
            }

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

        // Юниты
        this.map.soldiers.forEach(s => {
            if (s.team === this.playerTeam || this.visibleEnemies.has(s.id)) {
                let spriteKey = TEAMS[s.team].sprite;
                if (s.isVehicle) spriteKey = s.team === 'LAZAR' ? 'BTR_LAZAR' : 'BTR_CERBER';

                const img = Assets.getImage(spriteKey);
                if (img) {
                    const w = s.isVehicle ? ts * 2 : ts;
                    ctx.drawImage(img, s.x * ts, s.y * ts, w, ts);
                } else {
                    ctx.fillStyle = s.isVehicle ? '#888' : (s.team === 'LAZAR' ? '#4af' : '#f44');
                    if (s.isVehicle) {
                        ctx.fillRect(s.x * ts, s.y * ts, ts * 2, ts);
                    } else {
                        ctx.beginPath(); ctx.arc(s.x * ts + ts/2, s.y * ts + ts/2, ts/3, 0, Math.PI*2); ctx.fill();
                    }
                }
            }
        });

        // Туман
        ctx.fillStyle = CONFIG.FOG_COLOR;
        for (let x = 0; x < this.map.width; x++) {
            for (let y = 0; y < this.map.height; y++) {
                if (!this._isVisible(x, y)) ctx.fillRect(x * ts, y * ts, ts, ts);
            }
        }

        // Сетка
        ctx.strokeStyle = CONFIG.GRID_COLOR;
        ctx.beginPath();
        for (let x = 0; x <= this.map.width; x++) { ctx.moveTo(x * ts + 0.5, 0); ctx.lineTo(x * ts + 0.5, this.map.height * ts); }
        for (let y = 0; y <= this.map.height; y++) { ctx.moveTo(0, y * ts + 0.5); ctx.lineTo(this.map.width * ts, y * ts + 0.5); }
        ctx.stroke();

        // Выделение
        if (this.selectedSoldier) {
            ctx.strokeStyle = '#fff';
            ctx.lineWidth = 2;
            const w = this.selectedSoldier.isVehicle ? ts * 2 : ts;
            ctx.strokeRect(this.selectedSoldier.x * ts, this.selectedSoldier.y * ts, w, ts);
        }

        // Курсор
        const { x, y } = this.hover;
        if (this.map.getTile(x, y)) {
            ctx.strokeStyle = CONFIG.HOVER_COLOR; ctx.lineWidth = 1;
            ctx.strokeRect(x * ts + 1, y * ts + 1, ts - 2, ts - 2);
        }

        ctx.restore();
    }
}