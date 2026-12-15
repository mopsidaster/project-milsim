// Стрельба, потери и условие победы.

Object.assign(Game.prototype, {

    _canDamageTarget(attacker, target) {
        if (!attacker || !target) return false;
        if (!target.isVehicle) return true;
        if (attacker.isVehicle) return true;
        if (attacker.weaponType === 'RPG7') return true;
        return target.vehicleType === 'BM';
    },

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
                if (!this._canDamageTarget(attacker, target)) {
                    if (!silent) this.onMessage('Броня');
                    continue;
                }
                let hpDmg = weapon.hpDmg;
                let armorDmg = weapon.armorDmg;
                // Пехота наносит бронемашине половинный урон (кроме РПГ).
                if (target.isVehicle && target.vehicleType === 'BM' &&
                    !attacker.isVehicle && !weapon.isRPG) {
                    hpDmg = Math.floor(hpDmg / 2);
                    armorDmg = Math.floor(armorDmg / 2);
                }
                target.takeDamage(hpDmg, armorDmg); hits++;
            }
        }
        if (hits > 0 && tile.type === 'FOREST' && target.team !== attacker.team) target.revealedTurn = this.turn;
        if (!silent) this.onMessage(`Попаданий: ${hits}/${weapon.shots}`);
        this._cleanupDead(); this._checkWin();
    },

    _checkMelee() {
        const groups = {};
        this.map.soldiers.forEach(s => { if (!s.isDead) { const k = `${s.x},${s.y}`; (groups[k] = groups[k] || []).push(s); } });
        let any = false;
        for (const arr of Object.values(groups)) {
            if (new Set(arr.map(s => s.team)).size > 1) { arr.forEach(s => s.isDead = true); any = true; }
        }
        if (any) { this.onMessage('Рукопашная!'); this._cleanupDead(); this._checkWin(); }
    },

    _cleanupDead() {
        let towerDestroyed = false;
        this.map.soldiers.forEach(s => {
            if (s.isTower && s.isDead) {
                towerDestroyed = true;
                this.onMessage('Разведвышка уничтожена!');
            }
            if (s.isVehicle && s.isDead) {
                if (s.passengers.length > 0) {
                    this.onMessage(`${s.getLabel ? s.getLabel() : 'БТР'} уничтожен! Экипаж погиб.`);
                    s.passengers.forEach(p => {
                        p.isDead = true;
                        p.isPassenger = false;
                        if (this.capture) this._queueRespawn(p);
                    });
                    s.passengers = [];
                }
                if (this.capture) this._queueRespawn(s);

                this.wrecks.push({ x: s.x, y: s.y, team: s.team, vehicleType: s.vehicleType || 'BTR' });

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
            if (!s.isVehicle && !s.isTower && !s.isPassenger && s.isDead && this.capture) {
                this._queueRespawn(s);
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
    },

    _checkWin() {
        if (this.phase === 'GAME_OVER') return;
        // В режиме захвата победа определяется только точками и таймером удержания.
        if (this.mode === 'CAPTURE' || this.isCaptureMode) return;
        const alive = {
            player: this.map.soldiers.some(s => s.team === this.playerTeam && !s.isTower),
            enemy:  this.map.soldiers.some(s => s.team === this.enemyTeam && !s.isTower),
        };
        if (!alive.player && !alive.enemy) return;
        if (!alive.player) { this.phase = 'GAME_OVER'; this.onMessage('Поражение'); setTimeout(() => window.currentUI.showGameOver(false), 500); }
        else if (!alive.enemy) { this.phase = 'GAME_OVER'; this.onMessage('Победа!'); setTimeout(() => window.currentUI.showGameOver(true), 500); }
        this.onStateChange();
    }
});
