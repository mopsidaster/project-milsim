// Режим «Захват точки»: точки, таймеры, победа и возрождения.

Object.assign(Game.prototype, {

    _initCaptureMode() {
        this.capture = null;
        if (!this.map || this.map.mode !== 'CAPTURE') return;
        const data = CaptureMode.ensure(this.map);
        const teamSize = this.teamSize || {};
        this.capture = {
            points: data.points.map((p, i) => ({
                id: p.id || `cp_${i}`,
                name: p.name || `Точка ${i + 1}`,
                x: p.x,
                y: p.y,
                zone: p.zone || CONFIG.CAPTURE.ZONE_RADIUS,
                owner: null,
                progress: 0,
                capturingTeam: null
            })),
            winner: null,
            winTeam: null,
            winTimer: 0,
            respawns: [],
            uiTimer: 0
        };
        this.map.soldiers.forEach(s => {
            if (s.isTower) return;
            if (s.respawnsLeft == null) {
                const key = s.isVehicle ? 'vehicleRespawns' : 'soldierRespawns';
                s.respawnsLeft = teamSize[key] != null ? teamSize[key] : (s.isVehicle ? 1 : 2);
            }
        });
    },

    _captureInZone(point, x, y) {
        const zone = point.zone || 0;
        return Math.max(Math.abs(x - point.x), Math.abs(y - point.y)) <= zone;
    },

    _captureUnitInZone(point, unit) {
        if (!point || !unit) return false;
        if (unit.isVehicle) {
            return this._captureInZone(point, unit.x, unit.y) ||
                this._captureInZone(point, unit.x + 1, unit.y);
        }
        return this._captureInZone(point, unit.x, unit.y);
    },

    _captureCounts(point) {
        const counts = { LAZAR: 0, CERBER: 0 };
        this.map.soldiers.forEach(s => {
            if (s.isDead || s.isVehicle || s.isTower) return;
            if (this._captureInZone(point, s.x, s.y)) {
                counts[s.team] = (counts[s.team] || 0) + 1;
            }
        });
        return counts;
    },

    _captureTeamZoneCount(team) {
        if (!this.capture) return 0;
        return this.map.soldiers.filter(s => (
            s.team === team && !s.isDead && !s.isVehicle && !s.isTower &&
            this.capture.points.some(p => this._captureInZone(p, s.x, s.y))
        )).length;
    },

    _captureTimeFor(soldiers) {
        return CaptureMode.captureTime(this.map, soldiers);
    },

    _captureUnitInsideAnyPoint(unit) {
        if (!this.capture) return false;
        return this.capture.points.some(p => this._captureUnitInZone(p, unit));
    },

    _updateCapture(dt) {
        if (!this.capture || this.phase === 'GAME_OVER') return false;
        let changed = false;
        const teams = ['LAZAR', 'CERBER'];

        for (const point of this.capture.points) {
            const counts = this._captureCounts(point);
            const present = teams.filter(t => counts[t] > 0);
            const prevOwner = point.owner;
            const prevProgress = point.progress;

            if (present.length === 1) {
                const team = present[0];
                if (point.owner === team) {
                    point.capturingTeam = null;
                    point.progress = 0;
                } else {
                    if (point.capturingTeam !== team) {
                        point.capturingTeam = team;
                        point.progress = 0;
                    }
                    point.progress += dt / this._captureTimeFor(counts[team]);
                    if (point.progress >= 1) {
                        point.owner = team;
                        point.progress = 0;
                        point.capturingTeam = null;
                        this.onMessage(`Точка «${point.name}» захвачена: ${TEAMS[team].name}`);
                    }
                }
            } else if (present.length === 2) {
                // Спорная зона: захват приостановлен.
            } else if (point.progress > 0) {
                const decay = this._captureTimeFor(1) * 2;
                point.progress = Math.max(0, point.progress - dt / decay);
                if (point.progress === 0) point.capturingTeam = null;
            }

            if (prevOwner !== point.owner || prevProgress !== point.progress) changed = true;
        }

        // Условие победы: все точки захвачены и есть преимущество в зонах точек.
        const allOwnedBy = team => (
            this.capture.points.length > 0 &&
            this.capture.points.every(p => p.owner === team)
        );
        let candidate = null;
        for (const team of teams) {
            if (!allOwnedBy(team)) continue;
            const other = team === 'LAZAR' ? 'CERBER' : 'LAZAR';
            if (this._captureTeamZoneCount(team) > this._captureTeamZoneCount(other)) {
                candidate = team;
                break;
            }
        }
        const prevWinTeam = this.capture.winTeam;
        const prevWinTimer = this.capture.winTimer;
        if (candidate && candidate === this.capture.winTeam) {
            this.capture.winTimer += dt;
            if (this.capture.winTimer >= CONFIG.CAPTURE.WIN_HOLD_TIME) {
                this._finishCapture(candidate);
                return true;
            }
        } else if (candidate) {
            this.capture.winTeam = candidate;
            this.capture.winTimer = 0;
        } else {
            this.capture.winTeam = null;
            this.capture.winTimer = 0;
        }
        if (prevWinTeam !== this.capture.winTeam || prevWinTimer !== this.capture.winTimer) changed = true;

        if (this._updateCaptureRespawns(dt)) changed = true;

        this.capture.uiTimer -= dt;
        if (this.capture.uiTimer <= 0) {
            this.capture.uiTimer = 0.2;
            if (typeof this.onCaptureChange === 'function') this.onCaptureChange();
        }
        return changed;
    },

    _queueRespawn(unit) {
        if (!this.capture || !unit || unit.isTower) return;
        if (!(unit.respawnsLeft > 0)) return;
        unit.respawnsLeft -= 1;
        this.capture.respawns.push({
            team: unit.team,
            vehicle: !!unit.isVehicle,
            vehicleType: unit.isVehicle ? (unit.vehicleType || 'BTR') : null,
            classType: unit.classType,
            weaponType: unit.weaponType,
            respawnsLeft: unit.respawnsLeft,
            timer: (CONFIG.CAPTURE && CONFIG.CAPTURE.RESPAWN_DELAY) || 8
        });
        const label = unit.isVehicle
            ? (unit.vehicleType === 'BM' ? 'бронемашина' : 'БТР')
            : (CLASSES[unit.classType] ? CLASSES[unit.classType].label : 'Солдат');
        this.onMessage(`Возрождение: ${label} (${TEAMS[unit.team].name})`);
    },

    _updateCaptureRespawns(dt) {
        if (!this.capture.respawns.length) return false;
        let changed = false;
        for (let i = this.capture.respawns.length - 1; i >= 0; i--) {
            const entry = this.capture.respawns[i];
            entry.timer -= dt;
            if (entry.timer > 0) continue;
            const unit = this._spawnFromQueue(entry);
            if (unit) {
                this.capture.respawns.splice(i, 1);
                changed = true;
            } else {
                entry.timer = 0.5; // нет свободного места у точки возрождения
            }
        }
        if (changed) {
            this._updateMorale();
            this._updateVisibility();
        }
        return changed;
    },

    _spawnFromQueue(entry) {
        if (entry.vehicle) {
            const spot = CaptureMode.findFreeVehicleSpot(this.map, entry.team);
            if (!spot) return null;
            const v = new Vehicle(CaptureMode._nextId(), entry.team, spot.x, spot.y, entry.vehicleType || 'BTR');
            v.respawnsLeft = entry.respawnsLeft;
            this.map.addSoldier(v);
            if (this.isRtt) this._initRttUnit(v);
            return v;
        }
        const spot = CaptureMode.findFreeInfantrySpot(this.map, entry.team);
        if (!spot) return null;
        const s = new Soldier(CaptureMode._nextId(), entry.team, spot.x, spot.y);
        s.applyClass(CLASSES[entry.classType] ? entry.classType : 'ASSAULT');
        s.applyWeapon(WEAPONS[entry.weaponType] ? entry.weaponType : 'AK74');
        s.respawnsLeft = entry.respawnsLeft;
        this.map.addSoldier(s);
        if (this.isRtt) this._initRttUnit(s);
        return s;
    },

    _finishCapture(team) {
        if (this.phase === 'GAME_OVER') return;
        this.phase = 'GAME_OVER';
        this.capture.winner = team;
        const won = team === this.playerTeam;
        this.onMessage(won
            ? 'Победа! Все точки под контролем, преимущество удержано.'
            : 'Поражение! Противник удержал все точки.');
        if (typeof this.onStateChange === 'function') this.onStateChange();
        if (typeof this.onCaptureChange === 'function') this.onCaptureChange();
        setTimeout(() => {
            if (window.currentUI) window.currentUI.showGameOver(won, 'capture');
        }, 500);
        this.render();
    },

    // Ближайшая точка, которую команде ещё предстоит захватить (или удержать).
    _captureObjectivePoint(unit) {
        if (!this.capture || !this.capture.points.length) return null;
        const notOwned = this.capture.points.filter(p => p.owner !== unit.team);
        const pool = notOwned.length ? notOwned : this.capture.points;
        let best = null;
        let bestScore = Infinity;
        for (const point of pool) {
            let score = Math.max(Math.abs(unit.x - point.x), Math.abs(unit.y - point.y));
            // Аккуратно распределяем силы: не толпим всех у одной точки.
            let allies = 0;
            for (const ally of this.map.soldiers) {
                if (ally === unit || ally.team !== unit.team || ally.isDead || ally.isTower) continue;
                if (this._captureInZone(point, ally.x, ally.y)) allies += 0.6;
                else if (ally.rttMoveTarget && this._captureInZone(point, ally.rttMoveTarget.x, ally.rttMoveTarget.y)) allies += 0.4;
            }
            score += allies * 2;
            if (this._captureInZone(point, unit.x, unit.y) && point.owner !== unit.team) score -= 0.5;
            if (score < bestScore) {
                bestScore = score;
                best = point;
            }
        }
        return best;
    },

    _rttAssignCaptureObjective(unit) {
        const point = this._captureObjectivePoint(unit);
        if (!point) return false;
        if (this._captureUnitInZone(point, unit)) return false;
        const goalFn = (x, y) => (
            this._rttNodeValid(unit, x, y) &&
            Math.max(Math.abs(x - point.x), Math.abs(y - point.y)) <= point.zone
        );
        const path = this._rttFindPath(unit, null, null, {
            goalFn,
            heuristicX: point.x,
            heuristicY: point.y
        });
        if (!path || !path.length) return false;
        const last = path[path.length - 1];
        unit.rttPath = path;
        unit.rttMoveTarget = { x: last.x, y: last.y };
        unit.rttAttackTarget = null;
        unit.rttBlockedTime = 0;
        return true;
    },

    _captureRgba(team, alpha) {
        if (team === 'LAZAR') return `rgba(74, 175, 255, ${alpha})`;
        if (team === 'CERBER') return `rgba(255, 68, 68, ${alpha})`;
        return `rgba(240, 240, 240, ${alpha})`;
    },

    _drawCapturePoints(ctx, ts) {
        if (!this.capture) return;
        for (const point of this.capture.points) {
            const zone = point.zone || 0;
            const x0 = point.x - zone;
            const y0 = point.y - zone;
            const size = zone * 2 + 1;
            const zoneColor = point.owner || point.capturingTeam;

            // Зона точки
            ctx.fillStyle = this._captureRgba(zoneColor, 0.14);
            for (let dx = -zone; dx <= zone; dx++) {
                for (let dy = -zone; dy <= zone; dy++) {
                    const tile = this.map.getTile(point.x + dx, point.y + dy);
                    if (!tile) continue;
                    ctx.fillRect((point.x + dx) * ts, (point.y + dy) * ts, ts, ts);
                }
            }
            ctx.strokeStyle = this._captureRgba(zoneColor, 0.75);
            ctx.lineWidth = 2;
            ctx.strokeRect(x0 * ts + 1, y0 * ts + 1, size * ts - 2, size * ts - 2);

            // Маркер точки
            const cx = point.x * ts + ts / 2;
            const cy = point.y * ts + ts / 2;
            ctx.beginPath();
            ctx.arc(cx, cy, ts * 0.42, 0, Math.PI * 2);
            ctx.fillStyle = point.owner ? this._captureRgba(point.owner, 0.95) : 'rgba(30, 30, 30, 0.9)';
            ctx.fill();
            ctx.lineWidth = 2;
            ctx.strokeStyle = '#fff';
            ctx.stroke();

            if (point.progress > 0 && point.capturingTeam) {
                ctx.beginPath();
                ctx.arc(cx, cy, ts * 0.55, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, point.progress));
                ctx.strokeStyle = this._captureRgba(point.capturingTeam, 1);
                ctx.lineWidth = 3;
                ctx.stroke();
            }

            // Название точки
            ctx.font = 'bold 10px Arial';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'bottom';
            const label = point.name;
            const labelY = y0 * ts - 4;
            ctx.lineWidth = 3;
            ctx.strokeStyle = 'rgba(0, 0, 0, 0.8)';
            ctx.strokeText(label, cx, labelY);
            ctx.fillStyle = point.owner ? this._captureRgba(point.owner, 1) : '#fff';
            ctx.fillText(label, cx, labelY);
            ctx.textAlign = 'start';
            ctx.textBaseline = 'alphabetic';
        }
    }
});
