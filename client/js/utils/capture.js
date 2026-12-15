// Общие данные и помощники режима «Захват точки».

const CaptureMode = {
    empty() {
        return { spawns: [], vehicleSpawns: [], points: [] };
    },

    ensure(map) {
        if (!map.capture || typeof map.capture !== 'object') map.capture = this.empty();
        const c = map.capture;
        ['spawns', 'vehicleSpawns', 'points'].forEach(key => {
            if (!Array.isArray(c[key])) c[key] = [];
        });
        return c;
    },

    isCaptureMap(map) {
        return !!map && map.mode === 'CAPTURE';
    },

    mapScale(map) {
        return Math.sqrt((map.width * map.height) / (32 * 32));
    },

    // Время захвата точки: база 3 минуты, зависит от размера карты и числа солдат в зоне.
    captureTime(map, soldiers) {
        const base = (CONFIG.CAPTURE && CONFIG.CAPTURE.BASE_TIME) || 180;
        const minTime = (CONFIG.CAPTURE && CONFIG.CAPTURE.MIN_TIME) || 10;
        return Math.max(minTime, base * this.mapScale(map) / Math.max(1, soldiers));
    },

    validate(map, teamSize) {
        if (!this.isCaptureMap(map)) return null;
        const c = this.ensure(map);
        if (c.points.length === 0) return 'На карте нет ни одной точки захвата.';
        const maxPoints = (CONFIG.CAPTURE && CONFIG.CAPTURE.MAX_POINTS_32) || 1;
        if (map.width <= 32 && map.height <= 32 && c.points.length > maxPoints) {
            return 'Для карты 32×32 можно поставить только одну точку захвата.';
        }
        for (const team of ['LAZAR', 'CERBER']) {
            if (!c.spawns.some(s => s.team === team)) {
                return `Не указано возрождение команды ${TEAMS[team].name}.`;
            }
            const hasVehicles = teamSize && ((teamSize.btr || 0) + (teamSize.bm || 0) > 0);
            if (hasVehicles && !c.vehicleSpawns.some(s => s.team === team)) {
                return `Не указано возрождение техники команды ${TEAMS[team].name}.`;
            }
        }
        return null;
    },

    _nextId() {
        this._idCounter = (this._idCounter || 0) + 1;
        return Date.now() * 100 + (this._idCounter % 100);
    },

    _spawnSources(map, team, vehicle) {
        const c = this.ensure(map);
        let sources = (vehicle ? c.vehicleSpawns : c.spawns).filter(s => s.team === team);
        if (!sources.length) sources = c.spawns.filter(s => s.team === team);
        if (!sources.length) {
            // Карты без спавнов (DM): добавляем юнитов рядом с уже стоящими союзниками.
            const units = map.soldiers.filter(s => s.team === team && !s.isTower && !s.isDead);
            const preferred = units.filter(s => vehicle ? s.isVehicle : !s.isVehicle);
            const anchors = preferred.length ? preferred : units;
            sources = anchors.map(s => ({ x: s.x, y: s.y }));
        }
        if (!sources.length) {
            sources = [{
                x: team === 'LAZAR' ? 2 : Math.max(0, map.width - 4),
                y: team === 'LAZAR' ? 2 : Math.max(0, map.height - 3)
            }];
        }
        return sources;
    },

    _candidates(map, team, vehicle) {
        const sources = this._spawnSources(map, team, vehicle);
        const result = [];
        const maxR = 8;
        for (const src of sources) {
            for (let r = 0; r <= maxR; r++) {
                for (let dy = -r; dy <= r; dy++) {
                    for (let dx = -r; dx <= r; dx++) {
                        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
                        result.push({ x: src.x + dx, y: src.y + dy, r });
                    }
                }
            }
        }
        result.sort((a, b) => a.r - b.r);
        return result;
    },

    findFreeInfantrySpot(map, team) {
        for (const c of this._candidates(map, team, false)) {
            const tile = map.getTile(c.x, c.y);
            if (!tile || !tile.passable) continue;
            if (map.getSoldierAt(c.x, c.y)) continue;
            return c;
        }
        return null;
    },

    findFreeVehicleSpot(map, team) {
        for (const c of this._candidates(map, team, true)) {
            const t1 = map.getTile(c.x, c.y);
            const t2 = map.getTile(c.x + 1, c.y);
            if (!t1 || !t1.passable || !t2 || !t2.passable) continue;
            if (map.getSoldierAt(c.x, c.y) || map.getSoldierAt(c.x + 1, c.y)) continue;
            return c;
        }
        return null;
    },

    // Дозаполняет карту юнитами команды согласно выбранному размеру команды.
    ensureRoster(map, teamSize) {
        if (!map || !teamSize) return map;
        const c = this.ensure(map);
        ['LAZAR', 'CERBER'].forEach(team => {
            const target = teamSize.soldiers || 0;
            let count = map.soldiers.filter(s => s.team === team && !s.isVehicle && !s.isTower).length;
            while (count < target) {
                const spot = this.findFreeInfantrySpot(map, team);
                if (!spot) break;
                const s = new Soldier(this._nextId(), team, spot.x, spot.y);
                s.applyClass('ASSAULT');
                s.applyWeapon('AK74');
                map.addSoldier(s);
                count++;
            }
            ['BTR', 'BM'].forEach(vehicleType => {
                const limit = vehicleType === 'BM' ? (teamSize.bm || 0) : (teamSize.btr || 0);
                let have = map.soldiers.filter(s => s.team === team && s.isVehicle &&
                    (s.vehicleType || 'BTR') === vehicleType).length;
                while (have < limit) {
                    const spot = this.findFreeVehicleSpot(map, team);
                    if (!spot) break;
                    map.addSoldier(new Vehicle(this._nextId(), team, spot.x, spot.y, vehicleType));
                    have++;
                }
            });
        });
        return map;
    },

    // Приводит состав обеих команд к выбранному размеру: убирает лишних и добирает недостающих.
    syncRoster(map, teamSize) {
        if (!map || !teamSize) return map;
        const toRemove = new Set();
        ['LAZAR', 'CERBER'].forEach(team => {
            ['BTR', 'BM'].forEach(vehicleType => {
                const limit = vehicleType === 'BM' ? (teamSize.bm || 0) : (teamSize.btr || 0);
                const vehicles = map.soldiers.filter(s => s.team === team && s.isVehicle &&
                    (s.vehicleType || 'BTR') === vehicleType);
                for (let i = limit; i < vehicles.length; i++) toRemove.add(vehicles[i]);
            });
            const target = teamSize.soldiers || 0;
            const soldiers = map.soldiers.filter(s => s.team === team && !s.isVehicle && !s.isTower);
            for (let i = target; i < soldiers.length; i++) toRemove.add(soldiers[i]);
        });
        if (toRemove.size) {
            map.soldiers = map.soldiers.filter(s => !toRemove.has(s));
        }
        return this.ensureRoster(map, teamSize);
    },

    // Раскладывает роли по лимитам команды (для стартового состава).
    fillRoles(soldiers, teamSize) {
        const limits = (teamSize && teamSize.roles) || {};
        const remaining = { ...limits };
        const order = Object.keys(CLASSES).filter(k => (limits[k] || 0) > 0);
        let index = 0;
        soldiers.forEach(s => {
            while (index < order.length && !(remaining[order[index]] > 0)) index++;
            if (index < order.length) {
                s.applyClass(order[index]);
                remaining[order[index]]--;
            } else {
                s.applyClass('ASSAULT');
            }
        });
    },

    // Список оружия для ИИ с учётом лимитов команды.
    buildWeaponList(count, teamSize) {
        const limits = (teamSize && teamSize.weapons) || {};
        const list = [];
        Object.entries(limits).forEach(([weapon, limit]) => {
            for (let i = 0; i < limit && list.length < count; i++) list.push(weapon);
        });
        while (list.length < count) {
            list.push(Math.random() < 0.5 ? 'AK74' : 'MP5');
        }
        // Перемешиваем, чтобы лимитированное оружие не доставалось одним и тем же бойцам.
        for (let i = list.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [list[i], list[j]] = [list[j], list[i]];
        }
        return list;
    }
};
