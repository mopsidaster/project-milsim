// RTT: базовые расчёты и параметры юнитов.

Object.assign(Game.prototype, {

    // ===================== RTT: экспериментальный режим =====================
    _initRttUnits() {
        this.map.soldiers.forEach(s => this._initRttUnit(s));
    },

    _initRttUnit(s) {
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
    },

    _vehicleStats(unit) {
        return (unit && unit.stats) || BTR_STATS;
    },

    _getUnitRenderPos(s) {
        if (this.isRtt && s.rttRenderX != null && s.rttRenderY != null) {
            return { x: s.rttRenderX, y: s.rttRenderY };
        }
        return { x: s.x, y: s.y };
    },

    _rttRangeOf(unit) {
        if (unit.isVehicle) return this._vehicleStats(unit).range;
        if (unit.weaponType === 'RPG7') return WEAPONS.RPG7.range;
        const weapon = WEAPONS[unit.weaponType];
        return weapon ? weapon.range : 3;
    },

    _rttSightRange(unit) {
        return Math.max(1, (unit.visibility || 0) + (CONFIG.RTT.SIGHT_BONUS || 0));
    },

    _rttEngageRange(unit) {
        return Math.min(this._rttRangeOf(unit), this._rttSightRange(unit));
    },

    _rttPreferredRange(unit) {
        const maxRange = this._rttEngageRange(unit);
        if (unit.isVehicle) return Math.min(this._vehicleStats(unit).range, maxRange);
        if (unit.weaponType === 'MP5') return Math.min(2, maxRange);
        if (unit.weaponType === 'AK74') return Math.min(3, maxRange);
        return Math.min(4, maxRange);
    },

    _rttCooldownFor(unit) {
        const cooldowns = CONFIG.RTT.FIRE_COOLDOWNS || {};
        let cooldown = unit.isVehicle
            ? (cooldowns[unit.vehicleType || 'BTR'] || 1.4)
            : (cooldowns[unit.weaponType] || 1.0);
        if (unit.team === this.enemyTeam) {
            cooldown *= CONFIG.RTT.AI_FIRE_COOLDOWN_MULT || 1;
        }
        return cooldown;
    },

    _rttCanEngage(unit, target) {
        if (!unit || !target || unit.isDead || target.isDead || unit.isTower) return false;
        return this._canDamageTarget(unit, target);
    },

    _rttPointsAt(x, y, unit) {
        return unit.isVehicle
            ? [{ x, y }, { x: x + 1, y }]
            : [{ x, y }];
    },

    _rttTargetPoints(target) {
        const x = target.rttRenderX != null ? target.rttRenderX : target.x;
        const y = target.rttRenderY != null ? target.rttRenderY : target.y;
        return target.isVehicle
            ? [{ x, y }, { x: x + 1, y }]
            : [{ x, y }];
    },

    _rttUnitPoints(unit) {
        const pos = this._getUnitRenderPos(unit);
        return this._rttPointsAt(pos.x, pos.y, unit);
    },

    _rttMinChebyshev(pointsA, pointsB) {
        let best = Infinity;
        for (const a of pointsA) {
            for (const b of pointsB) {
                const d = Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
                if (d < best) best = d;
            }
        }
        return best;
    },

    _rttUnitDistance(a, b) {
        return this._rttMinChebyshev(this._rttUnitPoints(a), this._rttTargetPoints(b));
    },

    _rttNodeDistanceToUnit(x, y, unit, target) {
        return this._rttMinChebyshev(
            this._rttPointsAt(x, y, unit),
            this._rttTargetPoints(target)
        );
    },

    _rttNodeValid(unit, x, y) {
        const tile = this.map.getTile(x, y);
        if (!tile || !tile.passable) return false;
        if (unit.isVehicle) {
            const next = this.map.getTile(x + 1, y);
            if (!next || !next.passable) return false;
        }
        return true;
    },

    _rttCanStandAt(unit, x, y) {
        if (!this._rttNodeValid(unit, x, y)) return false;
        const cells = unit.isVehicle ? [{ x, y }, { x: x + 1, y }] : [{ x, y }];
        for (const c of cells) {
            const occupied = this.map.getSoldierAt(c.x, c.y);
            if (occupied && occupied.id !== unit.id) return false;
        }
        return true;
    }
});
