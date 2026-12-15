// RTT: движение юнитов и основной цикл обновления.

Object.assign(Game.prototype, {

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
                let baseSpeed = unit.isVehicle
                    ? (unit.vehicleType === 'BM' ? CONFIG.RTT.BM_SPEED : CONFIG.RTT.BTR_SPEED)
                    : CONFIG.RTT.INFANTRY_SPEED;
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
    },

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
                (this.isCaptureMode && unit.team === this.enemyTeam &&
                    (!this.aiVisibleEnemies.has(target.id) ||
                     this._rttUnitDistance(unit, target) > this._rttEngageRange(unit))) ||
                !this._rttCanEngage(unit, target))) {
                unit.rttAttackTarget = null;
                unit.rttPath = [];
                target = null;
            }

            if (unit.team === this.enemyTeam && !target &&
                !unit.rttMove && (!unit.rttPath || unit.rttPath.length === 0) &&
                unit.rttThinkTimer <= 0) {
                if (this.isCaptureMode) {
                    // В захвате приоритет — точки; стреляем только по видимым в радиусе.
                    const chosen = this._rttChooseTarget(unit, { onlyAiVisible: true, inRange: true });
                    if (chosen) {
                        unit.rttAttackTarget = chosen;
                        target = chosen;
                        unit.rttRepathTimer = 0;
                    } else {
                        this._rttAssignCaptureObjective(unit);
                    }
                } else {
                    const chosen = this._rttChooseTarget(unit, {});
                    if (chosen) {
                        unit.rttAttackTarget = chosen;
                        target = chosen;
                        unit.rttRepathTimer = 0;
                    }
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
});
