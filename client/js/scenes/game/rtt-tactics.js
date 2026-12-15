// RTT: выбор целей, укрытий и приказы.

Object.assign(Game.prototype, {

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
    },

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
    },

    _rttCoverScore(unit, x, y) {
        if (unit.isVehicle || unit.isTower) return 0;
        const tile = this.map.getTile(x, y);
        if (!tile) return 0;
        if (tile.type === 'TRENCH') return 1;
        if (tile.type === 'HOUSE') return 0.8;
        if (tile.type === 'FOREST') return 0.6;
        return 0;
    },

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
    },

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
    },

    _rttCancelStep(unit) {
        if (unit.rttMove) {
            unit.rttRenderX = unit.x;
            unit.rttRenderY = unit.y;
            unit.rttMove = null;
        }
    },

    _rttFaceTarget(unit, target) {
        if (!unit.isVehicle || !target) return;
        const pos = this._getUnitRenderPos(unit);
        const tpos = this._getUnitRenderPos(target);
        if (Math.abs(tpos.x - pos.x) > 0.25) unit.rttFacing = tpos.x > pos.x ? 1 : -1;
    },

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
    },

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
    },

    _rttAddMarker(x, y, type) {
        this._rttMoveMarkers.push({
            x, y, type, life: 0.55, maxLife: 0.55, id: ++this._rttMoveMarkerId
        });
    },

    _rttTryFire(unit, target) {
        if (!target || unit.isDead || unit.rttCooldown > 0 || unit.isTower) return false;
        if (this._rttUnitDistance(unit, target) > this._rttRangeOf(unit)) return false;
        unit.rttCooldown = this._rttCooldownFor(unit);
        this._rttFaceTarget(unit, target);
        const aiMiss = unit.team === this.enemyTeam ? (CONFIG.RTT.AI_MISS_CHANCE || 0) : 0;
        if (unit.isVehicle) {
            this._resolveVehicleShot(unit, target, true, aiMiss);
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
});
