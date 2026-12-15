// Пошаговый ИИ противника.

Object.assign(Game.prototype, {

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
    },

    _enemyAct(enemy) {
        const players = this.map.soldiers.filter(s => s.team === this.playerTeam && !s.isDead);
        if (players.length === 0) {
            if (this.isCaptureMode) this._enemyCaptureMove(enemy);
            return;
        }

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
                if (nearestBtr && !this.isCaptureMode) {
                    this._moveTowards(enemy, nearestBtr.x, nearestBtr.y, enemy.movePointsLeft);
                    return;
                }
            }

            if (infantry.length > 0 && !this.isCaptureMode) {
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
            if (!enemy.isVehicle && enemy.weaponType !== 'RPG7' && p.isVehicle) continue;

            const d = this._dist(enemy.x, enemy.y, p.x, p.y);
            if (d < nearestDist) { nearestDist = d; nearest = p; }
        }

        if (!nearest) {
            if (this.isCaptureMode) this._enemyCaptureMove(enemy);
            return;
        }

        if (enemy.isVehicle) {
            const stats = this._vehicleStats(enemy);
            if (nearestDist <= stats.range && enemy.shotsLeft > 0) {
                this._resolveVehicleShot(enemy, nearest);
                enemy.shotsLeft--;
            } else if (this.isCaptureMode && this._enemyCaptureMove(enemy)) {
                // Идём к точке захвата, а не за ближайшим врагом.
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

        if (this.isCaptureMode && this._enemyCaptureMove(enemy)) return;
        this._moveTowards(enemy, nearest.x, nearest.y, enemy.movePointsLeft);
    },

    // Пошаговый ИИ: движение к ближайшей незахваченной точке.
    _enemyCaptureMove(enemy) {
        if (!this.isCaptureMode) return false;
        const objective = this._captureObjectivePoint(enemy);
        if (!objective) return false;
        if (!this._captureUnitInZone(objective, enemy)) {
            this._moveTowards(enemy, objective.x, objective.y, enemy.movePointsLeft);
        }
        return true;
    },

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
    },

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
    },

    _resolveVehicleShot(attacker, target, silent = false, missBonus = 0) {
        const stats = this._vehicleStats(attacker);
        Assets.playSound(stats.sound, 0.7);
        this.effects.push(new Particle(attacker.x, attacker.y, 'tracer', target.x, target.y));

        if (missBonus > 0 && Math.random() < missBonus) return;

        const targetTile = this.map.getTile(target.x, target.y);
        if (!target.isVehicle && !target.isTower && targetTile && targetTile.type === 'TRENCH' &&
            Math.random() < TRENCH_BONUS.missChance) {
            if (!silent) this.onMessage('Техника промахнулась по цели в окопе');
            return;
        }

        let hpDmg = stats.hpDmg;
        let armorDmg = stats.armorDmg;
        // Прежний баланс БТР против БТР.
        if (target.isVehicle && attacker.vehicleType === 'BTR' && target.vehicleType === 'BTR') {
            hpDmg = 5;
            armorDmg = 15;
        }
        target.takeDamage(hpDmg, armorDmg);
        if (!silent) this.onMessage(`${attacker.getLabel ? attacker.getLabel() : 'Техника'} атакует!`);
        this._cleanupDead(); this._checkWin();
    },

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
});
