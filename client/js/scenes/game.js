class Game {
    constructor(canvas, mapData, playerTeam, teamSize, mode = 'DM') {
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d');

        const viewWidth = Math.min(mapData.width * CONFIG.TILE_SIZE, SCREEN_WIDTH);
        const viewHeight = Math.min(mapData.height * CONFIG.TILE_SIZE, SCREEN_HEIGHT);
        this.canvas.width = viewWidth;
        this.canvas.height = viewHeight;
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
        this.mode = mode;
        this.isRtt = mode === 'RTT';

        this.turn = 1;
        this.phase = this.isRtt ? 'RTT' : 'PLAYER';
        this.selectedSoldier = null;
        this.actionMode = 'MOVE';
        this.visibleEnemies = new Set();
        this.hover = { x: -1, y: -1 };
        this.tempVisibleTiles = new Map();

        this.effects = [];
        this.burningWrecks = [];
        this.wrecks = [];

        if (this.isRtt) {
            this.selectedUnits = [];
            this.rttElapsed = 0;
            this._rttVisibilityTimer = 0;
            this._rttMoraleTimer = 0;
            this._rttSelectionStart = null;
            this._rttSelectionBox = null;
            this._rttMoveMarkers = [];
            this._rttMoveMarkerId = 0;
            this.aiVisibleEnemies = new Set();
            this._initRttUnits();
        }

        this.currentAmbient = Assets.playRandomMenuMusic();

        this.onStateChange = () => {};
        this.onSoldierSelected = () => {};
        this.onMessage = () => {};

        if (this.isRtt) this._bindRttInput();
        else this._bindInput();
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
                if (s.team === team && !s.isVehicle && !s.isTower) {
                    s.applyMorale(hasCommander);
                    s.setInTrench(this._isInTrench(s));
                }
            });
        });
    }

    _isInTrench(soldier) {
        const tile = this.map.getTile(soldier.x, soldier.y);
        return !!(tile && tile.type === 'TRENCH');
    }

    destroy() {
        if (this.currentAmbient) this.currentAmbient.pause();
        window.currentGameInstance = null;
        cancelAnimationFrame(this._animationFrame);
        window.removeEventListener('keydown', this._onKeyDown);
        window.removeEventListener('keyup', this._onKeyUp);
        if (this._rttWindowMouseUp) window.removeEventListener('mouseup', this._rttWindowMouseUp);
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

        if (this.isRtt) {
            if (this._updateRtt(Math.min(dt, 0.1))) needsRender = true;
        }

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
        if (this.isRtt) return;
        if (!this.selectedSoldier || this.phase !== 'PLAYER') return;
        if (mode === 'DIG') {
            if (this.selectedSoldier.classType !== 'BUILDER' || this.selectedSoldier.isVehicle) return;
            if (this.selectedSoldier.movePointsLeft < 3) {
                this.onMessage('Для окопа нужно 3 очка передвижения');
                return;
            }
        }
        if (mode === 'BUILD_TOWER') {
            const error = this.getTowerBuildError(this.selectedSoldier);
            if (error) {
                this.onMessage(error);
                return;
            }
        }
        this.actionMode = mode;
        this.onStateChange();
        this.render();
    }

    _isDiggable(tile) {
        if (!tile || !tile.passable) return false;
        if (tile.type === 'TRENCH' || tile.type === 'HOUSE' || tile.type === 'WATER') return false;
        return !tile.type.startsWith('ROAD');
    }

    getTowerBuildError(builder) {
        if (!builder || builder.isVehicle || builder.isTower || builder.classType !== 'BUILDER') {
            return 'Нужен строитель';
        }
        if (this.map.soldiers.some(s => s.isTower && s.team === builder.team && !s.isDead)) {
            return 'У команды уже есть разведвышка';
        }
        const nearby = this.map.soldiers.filter(s =>
            s.team === builder.team && !s.isDead && !s.isVehicle && !s.isTower &&
            s.id !== builder.id && this._dist(builder.x, builder.y, s.x, s.y) <= 1
        );
        if (!nearby.some(s => s.classType === 'COMMANDER')) return 'Рядом нужен командир';
        if (!nearby.some(s => s.classType !== 'COMMANDER')) return 'Рядом нужен ещё один солдат';
        return null;
    }

    _handleDig(builder, x, y) {
        if (!builder || builder.classType !== 'BUILDER') return;
        if (builder.movePointsLeft < 3) {
            this.onMessage('Для окопа нужно 3 очка передвижения');
            return;
        }
        if (this._dist(builder.x, builder.y, x, y) > 1) {
            this.onMessage('Окоп можно копать только рядом со строителем');
            return;
        }
        const tile = this.map.getTile(x, y);
        if (!this._isDiggable(tile)) {
            this.onMessage('Здесь нельзя выкопать окоп');
            return;
        }
        const occupant = this.map.getSoldierAt(x, y);
        if (occupant && (occupant.isVehicle || occupant.isTower)) {
            this.onMessage('Клетка занята техникой или вышкой');
            return;
        }

        tile.type = 'TRENCH';
        tile.variant = null;
        builder.movePointsLeft -= 3;
        this.actionMode = 'MOVE';
        this._updateMorale();
        this.onMessage('Окоп готов');
        this.onStateChange();
        this.render();
    }

    _handleBuildTower(builder, x, y) {
        if (!builder || builder.classType !== 'BUILDER') return;
        const error = this.getTowerBuildError(builder);
        if (error) {
            this.onMessage(error);
            return;
        }
        if (this._dist(builder.x, builder.y, x, y) > 1) {
            this.onMessage('Вышку можно построить только рядом со строителем');
            return;
        }
        const tile = this.map.getTile(x, y);
        if (!tile || !tile.passable) {
            this.onMessage('Здесь нельзя построить вышку');
            return;
        }
        if (this.map.getSoldierAt(x, y)) {
            this.onMessage('Клетка занята');
            return;
        }

        const tower = new Tower(Date.now(), builder.team, x, y);
        this.map.addSoldier(tower);
        this.actionMode = 'MOVE';
        this._updateVisibility();
        this._updateMorale();
        this.onMessage('Разведвышка построена');
        this.onStateChange();
        this.render();
    }

    endPlayerTurn() {
        if (this.isRtt) return;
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
            if (s.team === this.playerTeam && !s.isTower) s.resetTurnActions();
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
        const enemies = this.map.soldiers.filter(s => s.team === this.enemyTeam && !s.isDead && !s.isTower);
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
            this._updateMorale();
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
            if (s.team !== attacker.team && this._dist(s.x, s.y, tx, ty) <= WEAPONS.RPG7.blastRadius) {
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

    _resolveBtrShot(attacker, target, silent = false, missBonus = 0) {
        Assets.playSound('SOUND_BTR', 0.7);
        this.effects.push(new Particle(attacker.x, attacker.y, 'tracer', target.x, target.y));

        if (missBonus > 0 && Math.random() < missBonus) return;

        const targetTile = this.map.getTile(target.x, target.y);
        if (!target.isVehicle && !target.isTower && targetTile && targetTile.type === 'TRENCH' &&
            Math.random() < TRENCH_BONUS.missChance) {
            if (!silent) this.onMessage('БТР промахнулся по цели в окопе');
            return;
        }

        if (target.isVehicle) target.takeDamage(5, 15);
        else target.takeDamage(5, 99);
        if (!silent) this.onMessage(`БТР атакует!`);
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

    // ===================== RTT: экспериментальный режим =====================

    _initRttUnits() {
        this.map.soldiers.forEach(s => {
            s.rttRenderX = s.x;
            s.rttRenderY = s.y;
            s.rttPath = [];
            s.rttMoveTarget = null;
            s.rttMove = null;
            s.rttAttackTarget = null;
            s.rttCooldown = Math.random() * 0.5;
            s.rttFacing = -1;
            s.rttWheelAngle = 0;
            s.rttThinkTimer = Math.random() * 0.35;
            s.rttRepathTimer = 0;
            s.rttBlockedTime = 0;
            s.rttTacticalTimer = 1 + Math.random() * 2;
        });
    }

    _getUnitRenderPos(s) {
        if (this.isRtt && s.rttRenderX != null && s.rttRenderY != null) {
            return { x: s.rttRenderX, y: s.rttRenderY };
        }
        return { x: s.x, y: s.y };
    }

    _rttRangeOf(unit) {
        if (unit.isVehicle) return BTR_STATS.range;
        if (unit.weaponType === 'RPG7') return WEAPONS.RPG7.range;
        const weapon = WEAPONS[unit.weaponType];
        return weapon ? weapon.range : 3;
    }

    _rttSightRange(unit) {
        return Math.max(1, (unit.visibility || 0) + (CONFIG.RTT.SIGHT_BONUS || 0));
    }

    _rttEngageRange(unit) {
        return Math.min(this._rttRangeOf(unit), this._rttSightRange(unit));
    }

    _rttPreferredRange(unit) {
        const maxRange = this._rttEngageRange(unit);
        if (unit.isVehicle) return Math.min(4, maxRange);
        if (unit.weaponType === 'MP5') return Math.min(2, maxRange);
        if (unit.weaponType === 'AK74') return Math.min(3, maxRange);
        return Math.min(4, maxRange);
    }

    _rttCooldownFor(unit) {
        const cooldowns = CONFIG.RTT.FIRE_COOLDOWNS || {};
        let cooldown = unit.isVehicle ? (cooldowns.BTR || 1.4) : (cooldowns[unit.weaponType] || 1.0);
        if (unit.team === this.enemyTeam) {
            cooldown *= CONFIG.RTT.AI_FIRE_COOLDOWN_MULT || 1;
        }
        return cooldown;
    }

    _rttCanEngage(unit, target) {
        if (!unit || !target || unit.isDead || target.isDead || unit.isTower) return false;
        if (target.isVehicle && !unit.isVehicle && unit.weaponType !== 'RPG7') return false;
        return true;
    }

    _rttPointsAt(x, y, unit) {
        return unit.isVehicle
            ? [{ x, y }, { x: x + 1, y }]
            : [{ x, y }];
    }

    _rttTargetPoints(target) {
        const x = target.rttRenderX != null ? target.rttRenderX : target.x;
        const y = target.rttRenderY != null ? target.rttRenderY : target.y;
        return target.isVehicle
            ? [{ x, y }, { x: x + 1, y }]
            : [{ x, y }];
    }

    _rttUnitPoints(unit) {
        const pos = this._getUnitRenderPos(unit);
        return this._rttPointsAt(pos.x, pos.y, unit);
    }

    _rttMinChebyshev(pointsA, pointsB) {
        let best = Infinity;
        for (const a of pointsA) {
            for (const b of pointsB) {
                const d = Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
                if (d < best) best = d;
            }
        }
        return best;
    }

    _rttUnitDistance(a, b) {
        return this._rttMinChebyshev(this._rttUnitPoints(a), this._rttTargetPoints(b));
    }

    _rttNodeDistanceToUnit(x, y, unit, target) {
        return this._rttMinChebyshev(
            this._rttPointsAt(x, y, unit),
            this._rttTargetPoints(target)
        );
    }

    _rttNodeValid(unit, x, y) {
        const tile = this.map.getTile(x, y);
        if (!tile || !tile.passable) return false;
        if (unit.isVehicle) {
            const next = this.map.getTile(x + 1, y);
            if (!next || !next.passable) return false;
        }
        return true;
    }

    _rttCanStandAt(unit, x, y) {
        if (!this._rttNodeValid(unit, x, y)) return false;
        const cells = unit.isVehicle ? [{ x, y }, { x: x + 1, y }] : [{ x, y }];
        for (const c of cells) {
            const occupied = this.map.getSoldierAt(c.x, c.y);
            if (occupied && occupied.id !== unit.id) return false;
        }
        return true;
    }

    _rttHeapPush(heap, node) {
        heap.push(node);
        let i = heap.length - 1;
        while (i > 0) {
            const p = (i - 1) >> 1;
            if (heap[p].f <= node.f) break;
            heap[i] = heap[p];
            i = p;
        }
        heap[i] = node;
    }

    _rttHeapPop(heap) {
        const root = heap[0];
        const last = heap.pop();
        if (heap.length === 0) return root;
        let i = 0;
        while (true) {
            const left = i * 2 + 1;
            const right = left + 1;
            if (left >= heap.length) break;
            const child = (right < heap.length && heap[right].f < heap[left].f) ? right : left;
            if (heap[child].f >= last.f) break;
            heap[i] = heap[child];
            i = child;
        }
        heap[i] = last;
        return root;
    }

    // A* по сетке. Занятость юнитов не учитывается — она проверяется
    // при каждом шаге, чтобы отряды не «застревали» в пробках приказа.
    _rttFindPath(unit, goalX, goalY, options = {}) {
        const startX = unit.x;
        const startY = unit.y;
        const goalFn = options.goalFn || ((x, y) => x === goalX && y === goalY);
        const heuristicX = options.heuristicX != null ? options.heuristicX : goalX;
        const heuristicY = options.heuristicY != null ? options.heuristicY : goalY;
        if (goalFn(startX, startY)) return [];
        if (!this._rttNodeValid(unit, startX, startY)) return null;

        const directions = [
            [0, -1, 1], [1, 0, 1], [0, 1, 1], [-1, 0, 1],
            [1, -1, Math.SQRT2], [1, 1, Math.SQRT2],
            [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]
        ];
        const key = (x, y) => `${x},${y}`;
        const heuristic = (x, y) => {
            const dx = Math.abs(x - heuristicX);
            const dy = Math.abs(y - heuristicY);
            return Math.max(dx, dy) + (Math.SQRT2 - 1) * Math.min(dx, dy);
        };
        const startKey = key(startX, startY);
        const open = [];
        const gScore = new Map([[startKey, 0]]);
        const cameFrom = new Map();
        const closed = new Set();
        this._rttHeapPush(open, {
            x: startX, y: startY, g: 0, f: heuristic(startX, startY)
        });
        let iterations = 0;

        while (open.length) {
            if (++iterations > 16000) break;
            const cur = this._rttHeapPop(open);
            const curKey = key(cur.x, cur.y);
            if (closed.has(curKey)) continue;
            if (goalFn(cur.x, cur.y)) {
                const path = [];
                let k = curKey;
                while (k !== startKey) {
                    const [px, py] = k.split(',').map(Number);
                    path.push({ x: px, y: py });
                    k = cameFrom.get(k);
                    if (k == null) return null;
                }
                path.reverse();
                return path;
            }
            closed.add(curKey);
            for (const [dx, dy, cost] of directions) {
                const nx = cur.x + dx;
                const ny = cur.y + dy;
                if (!this._rttNodeValid(unit, nx, ny)) continue;
                if (dx !== 0 && dy !== 0) {
                    if (!this._rttNodeValid(unit, cur.x + dx, cur.y) ||
                        !this._rttNodeValid(unit, cur.x, cur.y + dy)) continue;
                }
                if (options.avoidUnits && !this._rttCanStandAt(unit, nx, ny)) continue;
                if (options.avoidUnits && dx !== 0 && dy !== 0 &&
                    (!this._rttCanStandAt(unit, cur.x + dx, cur.y) ||
                     !this._rttCanStandAt(unit, cur.x, cur.y + dy))) continue;
                const nk = key(nx, ny);
                if (closed.has(nk)) continue;
                const ng = cur.g + cost;
                const prev = gScore.get(nk);
                if (prev !== undefined && ng >= prev - 1e-9) continue;
                gScore.set(nk, ng);
                cameFrom.set(nk, curKey);
                this._rttHeapPush(open, {
                    x: nx, y: ny, g: ng, f: ng + heuristic(nx, ny)
                });
            }
        }
        return null;
    }

    _rttFindPathToRange(unit, target, avoidUnits = false, rangeOverride = null) {
        const range = rangeOverride != null ? rangeOverride : this._rttRangeOf(unit);
        if (this._rttUnitDistance(unit, target) <= range) return [];
        const targetPoints = this._rttTargetPoints(target);
        let hx = 0, hy = 0;
        targetPoints.forEach(p => { hx += p.x; hy += p.y; });
        hx /= targetPoints.length;
        hy /= targetPoints.length;
        return this._rttFindPath(unit, null, null, {
            goalFn: (x, y) => this._rttNodeDistanceToUnit(x, y, unit, target) <= range,
            heuristicX: hx,
            heuristicY: hy,
            avoidUnits
        });
    }

    _rttChooseTarget(unit, options = {}) {
        if (unit.isTower) return null;
        const enemyTeam = unit.team === this.playerTeam ? this.enemyTeam : this.playerTeam;
        let candidates = this.map.soldiers.filter(s =>
            s.team === enemyTeam && !s.isDead && this._rttCanEngage(unit, s)
        );
        if (options.onlyVisible) {
            candidates = candidates.filter(s => this.visibleEnemies.has(s.id));
        }
        if (options.onlyAiVisible) {
            candidates = candidates.filter(s => this.aiVisibleEnemies.has(s.id));
        }
        if (options.inRange) {
            const range = unit.team === this.enemyTeam
                ? this._rttEngageRange(unit)
                : this._rttRangeOf(unit);
            candidates = candidates.filter(s => this._rttUnitDistance(unit, s) <= range);
        }
        if (!candidates.length) return null;
        if (unit.weaponType === 'RPG7') {
            const vehicles = candidates.filter(s => s.isVehicle);
            if (vehicles.length) candidates = vehicles;
        }
        let nearest = null;
        let best = Infinity;
        for (const s of candidates) {
            let score = this._rttUnitDistance(unit, s);
            if (unit.team !== this.playerTeam) {
                // Не даём всем бойцам сходиться на одной цели.
                let focus = 0;
                for (const ally of this.map.soldiers) {
                    if (ally !== unit && ally.team === unit.team && ally.rttAttackTarget === s) focus++;
                }
                score += focus * 1.25;
            }
            if (score < best) { best = score; nearest = s; }
        }
        return nearest;
    }

    _rttPickMoveTargets(units, tx, ty) {
        const candidates = [];
        const maxRadius = 8;
        for (let dy = -maxRadius; dy <= maxRadius; dy++) {
            for (let dx = -maxRadius; dx <= maxRadius; dx++) {
                const x = tx + dx;
                const y = ty + dy;
                const tile = this.map.getTile(x, y);
                if (!tile || !tile.passable) continue;
                candidates.push({
                    x, y,
                    dist: Math.max(Math.abs(dx), Math.abs(dy)),
                    sq: dx * dx + dy * dy
                });
            }
        }
        candidates.sort((a, b) => a.dist - b.dist || a.sq - b.sq);
        const used = new Set();
        const result = new Map();
        const ordered = units.slice().sort((a, b) =>
            Math.max(Math.abs(a.x - tx), Math.abs(a.y - ty)) -
            Math.max(Math.abs(b.x - tx), Math.abs(b.y - ty))
        );
        for (const unit of ordered) {
            for (const candidate of candidates) {
                const k = `${candidate.x},${candidate.y}`;
                if (used.has(k)) continue;
                if (!this._rttCanStandAt(unit, candidate.x, candidate.y)) continue;
                used.add(k);
                result.set(unit, candidate);
                break;
            }
        }
        return result;
    }

    _rttCoverScore(unit, x, y) {
        if (unit.isVehicle || unit.isTower) return 0;
        const tile = this.map.getTile(x, y);
        if (!tile) return 0;
        if (tile.type === 'TRENCH') return 1;
        if (tile.type === 'HOUSE') return 0.8;
        if (tile.type === 'FOREST') return 0.6;
        return 0;
    }

    _rttTacticalCandidates(unit, target) {
        const maxRange = this._rttEngageRange(unit);
        const preferred = this._rttPreferredRange(unit);
        const searchRadius = Math.ceil(maxRange) + 2;
        const candidates = [];
        for (let dy = -searchRadius; dy <= searchRadius; dy++) {
            for (let dx = -searchRadius; dx <= searchRadius; dx++) {
                const x = target.x + dx;
                const y = target.y + dy;
                if (!this._rttCanStandAt(unit, x, y)) continue;
                const dist = this._rttNodeDistanceToUnit(x, y, unit, target);
                if (dist > maxRange || dist < 1) continue;
                const cover = this._rttCoverScore(unit, x, y);
                const moveDist = Math.max(Math.abs(x - unit.x), Math.abs(y - unit.y));
                let score = cover * 2.5 - Math.abs(dist - preferred) * 0.4 - moveDist * 0.15;
                if (unit.isVehicle) {
                    const tile = this.map.getTile(x, y);
                    if (tile && typeof tile.type === 'string' && tile.type.startsWith('ROAD')) score += 0.35;
                }
                if (dist < preferred - 1) score -= 1;
                candidates.push({ x, y, score, cover, dist });
            }
        }
        candidates.sort((a, b) => b.score - a.score);
        return candidates;
    }

    _rttFindTacticalPath(unit, target, onlyIfBetter = false) {
        if (!target) return null;
        if (onlyIfBetter && unit.isVehicle) return null;
        let candidates = this._rttTacticalCandidates(unit, target);
        if (!candidates.length) return null;
        if (onlyIfBetter) {
            const currentCover = this._rttCoverScore(unit, unit.x, unit.y);
            candidates = candidates.filter(c => c.cover > currentCover + 0.2);
            if (!candidates.length) return null;
        }
        let tried = 0;
        for (const candidate of candidates) {
            const path = this._rttFindPath(unit, candidate.x, candidate.y, { avoidUnits: true });
            tried++;
            if (path && path.length > 0) {
                return { path, target: { x: candidate.x, y: candidate.y } };
            }
            if (tried >= 5) break;
        }
        return null;
    }

    _rttCancelStep(unit) {
        if (unit.rttMove) {
            unit.rttRenderX = unit.x;
            unit.rttRenderY = unit.y;
            unit.rttMove = null;
        }
    }

    _rttFaceTarget(unit, target) {
        if (!unit.isVehicle || !target) return;
        const pos = this._getUnitRenderPos(unit);
        const tpos = this._getUnitRenderPos(target);
        if (Math.abs(tpos.x - pos.x) > 0.25) unit.rttFacing = tpos.x > pos.x ? 1 : -1;
    }

    _rttOrderMove(units, tx, ty) {
        const targets = this._rttPickMoveTargets(units, tx, ty);
        for (const unit of units) {
            if (unit.isTower) continue;
            this._rttCancelStep(unit);
            unit.rttAttackTarget = null;
            unit.rttPath = [];
            unit.rttMoveTarget = null;
            unit.rttRepathTimer = 0;
            unit.rttBlockedTime = 0;
            const target = targets.get(unit);
            if (!target) continue;
            unit.rttMoveTarget = target;
            const path = this._rttFindPath(unit, target.x, target.y);
            if (path) unit.rttPath = path;
        }
    }

    _rttOrderAttack(units, target) {
        for (const unit of units) {
            if (unit.isTower || !this._rttCanEngage(unit, target)) continue;
            this._rttCancelStep(unit);
            unit.rttAttackTarget = target;
            unit.rttMoveTarget = null;
            unit.rttPath = [];
            unit.rttRepathTimer = 0;
            unit.rttBlockedTime = 0;
            if (this._rttUnitDistance(unit, target) > this._rttRangeOf(unit)) {
                const path = this._rttFindPathToRange(unit, target);
                if (path) unit.rttPath = path;
            }
        }
    }

    _rttAddMarker(x, y, type) {
        this._rttMoveMarkers.push({
            x, y, type, life: 0.55, maxLife: 0.55, id: ++this._rttMoveMarkerId
        });
    }

    _rttTryFire(unit, target) {
        if (!target || unit.isDead || unit.rttCooldown > 0 || unit.isTower) return false;
        if (this._rttUnitDistance(unit, target) > this._rttRangeOf(unit)) return false;
        unit.rttCooldown = this._rttCooldownFor(unit);
        this._rttFaceTarget(unit, target);
        const aiMiss = unit.team === this.enemyTeam ? (CONFIG.RTT.AI_MISS_CHANCE || 0) : 0;
        if (unit.isVehicle) {
            this._resolveBtrShot(unit, target, true, aiMiss);
        } else if (unit.weaponType === 'RPG7') {
            let tx = target.rttRenderX != null ? target.rttRenderX : target.x;
            let ty = target.rttRenderY != null ? target.rttRenderY : target.y;
            if (aiMiss > 0 && Math.random() < aiMiss) {
                const angle = Math.random() * Math.PI * 2;
                const scatter = 1.2 + Math.random() * 0.8;
                tx += Math.cos(angle) * scatter;
                ty += Math.sin(angle) * scatter;
            }
            this._executeRPGShot(unit, tx, ty);
        } else {
            const weapon = WEAPONS[unit.weaponType];
            if (!weapon) return false;
            this._resolveShot(unit, target, weapon, this._rttUnitDistance(unit, target), true, aiMiss);
        }
        return true;
    }

    _rttUpdateUnitMovement(unit, dt) {
        if (unit.isTower) {
            unit.rttRenderX = unit.x;
            unit.rttRenderY = unit.y;
            unit.rttMove = null;
            return false;
        }
        let changed = false;
        if (unit.rttMove) {
            const move = unit.rttMove;
            const prev = move.t;
            move.t = Math.min(1, move.t + dt / move.duration);
            const progress = move.t;
            unit.rttRenderX = move.fromX + (move.toX - move.fromX) * progress;
            unit.rttRenderY = move.fromY + (move.toY - move.fromY) * progress;
            if (unit.isVehicle) {
                const dx = move.toX - move.fromX;
                const dy = move.toY - move.fromY;
                const dir = dx !== 0 ? Math.sign(dx) : Math.sign(dy);
                unit.rttWheelAngle = (unit.rttWheelAngle + (progress - prev) * 4.5 * dir) % (Math.PI * 2);
            }
            changed = true;
            if (progress >= 1) {
                unit.rttRenderX = unit.x;
                unit.rttRenderY = unit.y;
                unit.rttMove = null;
                unit.rttBlockedTime = 0;
            }
        } else {
            unit.rttRenderX = unit.x;
            unit.rttRenderY = unit.y;
        }

        if (!unit.rttMove && unit.rttPath && unit.rttPath.length > 0) {
            const next = unit.rttPath[0];
            if (this._rttCanStandAt(unit, next.x, next.y)) {
                unit.rttPath.shift();
                const fromX = unit.x;
                const fromY = unit.y;
                unit.x = next.x;
                unit.y = next.y;
                const tile = this.map.getTile(unit.x, unit.y);
                let terrainMult = 1;
                if (tile) {
                    if (typeof tile.type === 'string' && tile.type.startsWith('ROAD')) terrainMult = CONFIG.RTT.ROAD_SPEED_MULT;
                    else if (tile.type === 'FOREST') terrainMult = CONFIG.RTT.FOREST_SPEED_MULT;
                    else if (tile.type === 'TRENCH') terrainMult = CONFIG.RTT.TRENCH_SPEED_MULT;
                }
                let baseSpeed = unit.isVehicle ? CONFIG.RTT.BTR_SPEED : CONFIG.RTT.INFANTRY_SPEED;
                if (unit.team === this.enemyTeam) baseSpeed *= CONFIG.RTT.AI_SPEED_MULT || 1;
                const duration = Math.max(0.05, 1 / (baseSpeed * terrainMult));
                unit.rttMove = {
                    fromX, fromY, toX: unit.x, toY: unit.y, t: 0, duration
                };
                if (unit.isVehicle) {
                    if (unit.x < fromX) unit.rttFacing = -1;
                    else if (unit.x > fromX) unit.rttFacing = 1;
                }
                unit.rttBlockedTime = 0;
                changed = true;
            } else {
                unit.rttBlockedTime = (unit.rttBlockedTime || 0) + dt;
                if (unit.rttBlockedTime > 0.65) {
                    let path = null;
                    if (unit.rttMoveTarget) {
                        path = this._rttFindPath(unit, unit.rttMoveTarget.x, unit.rttMoveTarget.y, { avoidUnits: true });
                        if (!path) {
                            const alternative = this._rttPickMoveTargets([unit], unit.rttMoveTarget.x, unit.rttMoveTarget.y).get(unit);
                            if (alternative &&
                                (alternative.x !== unit.rttMoveTarget.x || alternative.y !== unit.rttMoveTarget.y)) {
                                const altPath = this._rttFindPath(unit, alternative.x, alternative.y, { avoidUnits: true });
                                if (altPath) {
                                    unit.rttMoveTarget = alternative;
                                    path = altPath;
                                }
                            }
                        }
                    } else if (unit.rttAttackTarget) {
                        const range = unit.team === this.enemyTeam ? this._rttEngageRange(unit) : null;
                        path = this._rttFindPathToRange(unit, unit.rttAttackTarget, true, range);
                    }
                    if (path) unit.rttPath = path;
                    unit.rttBlockedTime = 0;
                }
            }
        }
        return changed;
    }

    _updateRtt(dt) {
        if (this.phase === 'GAME_OVER') return false;
        let changed = false;
        this.rttElapsed += dt;

        this._rttVisibilityTimer -= dt;
        if (this._rttVisibilityTimer <= 0) {
            this._updateVisibility();
            this._rttVisibilityTimer = 0.1;
        }
        this._rttMoraleTimer -= dt;
        if (this._rttMoraleTimer <= 0) {
            this._updateMorale();
            this._rttMoraleTimer = 0.25;
        }

        if (this._rttMoveMarkers.length) {
            for (let i = this._rttMoveMarkers.length - 1; i >= 0; i--) {
                const marker = this._rttMoveMarkers[i];
                marker.life -= dt;
                if (marker.life <= 0) this._rttMoveMarkers.splice(i, 1);
            }
            changed = true;
        }

        for (const unit of this.map.soldiers.slice()) {
            if (unit.isDead) continue;
            if (unit.rttCooldown > 0) unit.rttCooldown = Math.max(0, unit.rttCooldown - dt);
            if (unit.rttThinkTimer > 0) unit.rttThinkTimer -= dt;
            if (unit.rttRepathTimer > 0) unit.rttRepathTimer -= dt;
            if (unit.rttTacticalTimer > 0) unit.rttTacticalTimer -= dt;

            if (this._rttUpdateUnitMovement(unit, dt)) changed = true;
            if (unit.rttMoveTarget && !unit.rttMove &&
                (!unit.rttPath || unit.rttPath.length === 0)) {
                unit.rttMoveTarget = null;
            }
            if (unit.isTower) continue;

            let target = unit.rttAttackTarget;
            if (target && (target.isDead || !this.map.soldiers.includes(target) ||
                (unit.team === this.playerTeam && !this.visibleEnemies.has(target.id)) ||
                !this._rttCanEngage(unit, target))) {
                unit.rttAttackTarget = null;
                unit.rttPath = [];
                target = null;
            }

            if (unit.team === this.enemyTeam && !target &&
                !unit.rttMove && (!unit.rttPath || unit.rttPath.length === 0) &&
                unit.rttThinkTimer <= 0) {
                const chosen = this._rttChooseTarget(unit, {});
                if (chosen) {
                    unit.rttAttackTarget = chosen;
                    target = chosen;
                    unit.rttRepathTimer = 0;
                }
                unit.rttThinkTimer = 0.35 + Math.random() * 0.35;
            }

            if (target) {
                const range = unit.team === this.enemyTeam
                    ? this._rttEngageRange(unit)
                    : this._rttRangeOf(unit);
                const inRange = this._rttUnitDistance(unit, target) <= range;
                if (inRange) {
                    if (unit.rttPath && unit.rttPath.length) unit.rttPath = [];
                } else if (!unit.rttMove && (!unit.rttPath || unit.rttPath.length === 0) &&
                    unit.rttRepathTimer <= 0) {
                    if (unit.team === this.enemyTeam) {
                        const tactical = this._rttFindTacticalPath(unit, target);
                        if (tactical) {
                            unit.rttPath = tactical.path;
                            unit.rttMoveTarget = tactical.target;
                        } else {
                            const path = this._rttFindPathToRange(unit, target, false, range);
                            if (path && path.length) {
                                unit.rttPath = path;
                                unit.rttMoveTarget = null;
                            }
                        }
                    } else {
                        const path = this._rttFindPathToRange(unit, target);
                        if (path && path.length) unit.rttPath = path;
                    }
                    unit.rttRepathTimer = 0.45;
                }
            }

            if (unit.team === this.enemyTeam && target && unit.rttTacticalTimer <= 0) {
                if (!unit.isVehicle && !unit.rttMove &&
                    (!unit.rttPath || unit.rttPath.length === 0) &&
                    this._rttUnitDistance(unit, target) <= this._rttEngageRange(unit)) {
                    const tactical = this._rttFindTacticalPath(unit, target, true);
                    if (tactical) {
                        unit.rttPath = tactical.path;
                        unit.rttMoveTarget = tactical.target;
                    }
                }
                unit.rttTacticalTimer = 1.5 + Math.random() * 2;
            }

            if (unit.rttCooldown <= 0) {
                let fireTarget = null;
                const targetVisible = target && (unit.team === this.playerTeam
                    ? this.visibleEnemies.has(target.id)
                    : this.aiVisibleEnemies.has(target.id));
                const fireRange = unit.team === this.enemyTeam
                    ? this._rttEngageRange(unit)
                    : this._rttRangeOf(unit);
                if (target && targetVisible &&
                    this._rttUnitDistance(unit, target) <= fireRange &&
                    this._rttCanEngage(unit, target)) {
                    fireTarget = target;
                } else {
                    fireTarget = this._rttChooseTarget(unit, {
                        onlyVisible: unit.team === this.playerTeam,
                        onlyAiVisible: unit.team === this.enemyTeam,
                        inRange: true
                    });
                }
                if (fireTarget && this._rttTryFire(unit, fireTarget)) changed = true;
            }
        }
        return changed;
    }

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
    }

    _rttCanvasToWorld(canvasX, canvasY) {
        return {
            x: canvasX / this.zoom + this.cameraX,
            y: canvasY / this.zoom + this.cameraY
        };
    }

    _rttWorldPoint(e) {
        const p = this._rttCanvasPoint(e);
        const w = this._rttCanvasToWorld(p.x, p.y);
        w.canvasX = p.x;
        w.canvasY = p.y;
        return w;
    }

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
    }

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
    }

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
    }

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
    }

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

    _resolveShot(attacker, target, weapon, dist, silent = false, missBonus = 0) {
        if (weapon.sound) Assets.playSound(weapon.sound, 0.6);
        this.effects.push(new Particle(attacker.x, attacker.y, 'tracer', target.x, target.y));

        const tile = this.map.getTile(target.x, target.y);
        let hits = 0;
        for (let i = 0; i < weapon.shots; i++) {
            let missChance = 0.1 + tile.evasion + missBonus;
            if (attacker.weaponType === 'MOSIN' && dist <= 2) missChance += 0.3;
            if (!target.isVehicle && !target.isTower && tile.type === 'TRENCH') missChance += TRENCH_BONUS.missChance;
            if (Math.random() >= missChance) {
                if (target.isVehicle && attacker.weaponType !== 'RPG7') {
                    if (!silent) this.onMessage('Броня');
                    continue;
                }
                target.takeDamage(weapon.hpDmg, weapon.armorDmg); hits++;
            }
        }
        if (hits > 0 && tile.type === 'FOREST' && target.team !== attacker.team) target.revealedTurn = this.turn;
        if (!silent) this.onMessage(`Попаданий: ${hits}/${weapon.shots}`);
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
        let towerDestroyed = false;
        this.map.soldiers.forEach(s => {
            if (s.isTower && s.isDead) {
                towerDestroyed = true;
                this.onMessage('Разведвышка уничтожена!');
            }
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
        if (this.isRtt) {
            const alive = new Set(this.map.soldiers);
            for (const unit of this.map.soldiers) {
                if (unit.rttAttackTarget &&
                    (unit.rttAttackTarget.isDead || !alive.has(unit.rttAttackTarget))) {
                    unit.rttAttackTarget = null;
                    unit.rttPath = [];
                }
            }
            if (this.selectedUnits) {
                this.selectedUnits = this.selectedUnits.filter(u => !u.isDead && alive.has(u));
                if (!this.selectedSoldier && this.selectedUnits.length) {
                    this.selectedSoldier = this.selectedUnits[0];
                    this.onSoldierSelected(this.selectedSoldier);
                }
            }
        }
        this._updateMorale();
        if (towerDestroyed) this._updateVisibility();
    }

    _checkWin() {
        if (this.phase === 'GAME_OVER') return;
        const alive = {
            player: this.map.soldiers.some(s => s.team === this.playerTeam && !s.isTower),
            enemy:  this.map.soldiers.some(s => s.team === this.enemyTeam && !s.isTower),
        };
        if (!alive.player && !alive.enemy) return;
        if (!alive.player) { this.phase = 'GAME_OVER'; this.onMessage('Поражение'); setTimeout(() => window.currentUI.showGameOver(false), 500); }
        else if (!alive.enemy) { this.phase = 'GAME_OVER'; this.onMessage('Победа!'); setTimeout(() => window.currentUI.showGameOver(true), 500); }
        this.onStateChange();
    }

    _updateVisibility() {
        this.visibleEnemies.clear();
        if (this.isRtt) this.aiVisibleEnemies.clear();
        const players = this.map.soldiers.filter(s => s.team === this.playerTeam && !s.isDead);
        players.forEach(ps => {
            const points = ps.isVehicle ? [{x: ps.x, y: ps.y}, {x: ps.x + 1, y: ps.y}] : [{x: ps.x, y: ps.y}];
            points.forEach(pt => {
                this.map.soldiers.filter(s => s.team === this.enemyTeam && !s.isDead).forEach(es => {
                    const dist = this._dist(pt.x, pt.y, es.x, es.y);
                    let visRange = ps.visibility;
                    if (this.isRtt) {
                        visRange = this._rttSightRange(ps);
                    } else {
                        const esTile = this.map.getTile(es.x, es.y);
                        if (esTile && esTile.type === 'FOREST' && es.revealedTurn === -1 && !ps.isTower) visRange = Math.min(visRange, 2);
                    }
                    if (dist <= visRange) this.visibleEnemies.add(es.id);
                });
            });
        });
        for (const es of this.map.soldiers.filter(s => s.team === this.enemyTeam && !s.isDead)) {
            if (this.tempVisibleTiles.has(`${es.x},${es.y}`)) this.visibleEnemies.add(es.id);
        }
        if (this.isRtt) {
            const playersNow = this.map.soldiers.filter(s => s.team === this.playerTeam && !s.isDead);
            const enemiesNow = this.map.soldiers.filter(s => s.team === this.enemyTeam && !s.isDead);
            for (const enemy of enemiesNow) {
                const sight = this._rttSightRange(enemy);
                for (const player of playersNow) {
                    if (this._rttUnitDistance(enemy, player) <= sight) {
                        this.aiVisibleEnemies.add(player.id);
                    }
                }
            }
        }
        this.map.soldiers.forEach(s => { if (s.team === this.enemyTeam && s.revealedTurn !== -1 && !this.visibleEnemies.has(s.id)) s.revealedTurn = -1; });
    }

    _isVisible(x, y) {
        for (const ps of this.map.soldiers.filter(s => s.team === this.playerTeam && !s.isDead)) {
            const points = ps.isVehicle ? [{x: ps.x, y: ps.y}, {x: ps.x + 1, y: ps.y}] : [{x: ps.x, y: ps.y}];
            const vision = this.isRtt ? this._rttSightRange(ps) : ps.visibility;
            for (let pt of points) if (this._dist(pt.x, pt.y, x, y) <= vision) return true;
        }
        return this.tempVisibleTiles.has(`${x},${y}`);
    }

    _dist(x1, y1, x2, y2) { return Math.max(Math.abs(x1 - x2), Math.abs(y1 - y2)); }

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
    }

    _drawRttBtr(ctx, unit, img, tileX, tileY, w, h) {
        const ts = CONFIG.TILE_SIZE;
        const px = tileX * ts;
        const py = tileY * ts;
        const flip = unit.rttFacing > 0;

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
        const wheels = [
            { x: 0.216296, y: 0.795863 },
            { x: 0.396924, y: 0.795863 },
            { x: 0.622055, y: 0.795863 },
            { x: 0.798757, y: 0.795863 }
        ];
        const clipRX = 0.045812 * w;
        const clipRY = 0.125899 * h;
        const dotRX = 0.062173 * w;
        const dotRY = 0.170863 * h;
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
                radius = s.isVehicle ? BTR_STATS.range : (s.weaponType === 'RPG7' ? 5 : WEAPONS[s.weaponType].range);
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
            const wreckImg = Assets.getImage(w.team === 'LAZAR' ? 'WRECK_LAZAR' : 'WRECK_CERBER');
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
                    spriteKey = s.team === 'LAZAR' ? 'BTR_LAZAR' : 'BTR_CERBER';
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
}
