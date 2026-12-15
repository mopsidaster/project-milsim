class GameMap {
    constructor(width = CONFIG.DEFAULT_MAP_SIZE, height = CONFIG.DEFAULT_MAP_SIZE) {
        this.width = width;
        this.height = height;
        this.tiles = [];
        this.soldiers = [];
        this.mode = CONFIG.DEFAULT_MODE;
        this.teamSize = CONFIG.DEFAULT_TEAM_SIZE;
        this.capture = { spawns: [], vehicleSpawns: [], points: [] };

        for (let x = 0; x < width; x++) {
            this.tiles[x] = [];
            for (let y = 0; y < height; y++) {
                this.tiles[x][y] = new Tile(x, y, DEFAULT_TILE);
            }
        }
    }

    getTile(x, y) {
        if (x < 0 || y < 0 || x >= this.width || y >= this.height) return null;
        return this.tiles[x][y];
    }

    setType(x, y, type, variant = null) {
        const tile = this.getTile(x, y);
        if (tile) {
            tile.type = type;
            tile.variant = variant;
        }
    }

    addSoldier(entity) {
        this.soldiers.push(entity);
    }

    // Учитываем ширину (для БТР)
    getSoldierAt(x, y) {
        return this.soldiers.find(s => {
            if (s.isDead) return false;
            const w = s.width || 1;
            return x >= s.x && x < s.x + w && y === s.y;
        });
    }

    getTrenchMask(x, y) {
        let mask = 0;
        const connects = (tx, ty, oppositeBit) => {
            const tile = this.getTile(tx, ty);
            if (!tile || tile.type !== 'TRENCH') return false;
            return tile.variant == null || (tile.variant & oppositeBit) !== 0;
        };
        if (connects(x, y - 1, 4)) mask |= 1;
        if (connects(x + 1, y, 8)) mask |= 2;
        if (connects(x, y + 1, 1)) mask |= 4;
        if (connects(x - 1, y, 2)) mask |= 8;
        return mask;
    }

    getRoadMask(x, y) {
        let mask = 0;
        const connects = (tx, ty, oppositeBit) => {
            const tile = this.getTile(tx, ty);
            if (!tile || typeof tile.type !== 'string' || !tile.type.startsWith('ROAD')) return false;
            return tile.variant == null || (tile.variant & oppositeBit) !== 0;
        };
        if (connects(x, y - 1, 4)) mask |= 1;
        if (connects(x + 1, y, 8)) mask |= 2;
        if (connects(x, y + 1, 1)) mask |= 4;
        if (connects(x - 1, y, 2)) mask |= 8;
        return mask;
    }

    toJSON() {
        return {
            width: this.width,
            height: this.height,
            mode: this.mode,
            teamSize: this.teamSize,
            capture: this.capture || { spawns: [], vehicleSpawns: [], points: [] },
            tiles: this.tiles.map(col => col.map(t => (
                t.variant == null ? t.type : { type: t.type, variant: t.variant }
            ))),
            soldiers: this.soldiers.map(s => {
                // Сохраняем все нужные поля, включая isVehicle
                return {
                    id: s.id,
                    team: s.team,
                    x: s.x,
                    y: s.y,
                    classType: s.classType,
                    weaponType: s.weaponType,
                    isVehicle: s.isVehicle === true, // Явно приводим к boolean
                    vehicleType: s.isVehicle ? (s.vehicleType || 'BTR') : undefined
                };
            })
        };
    }

    static fromJSON(data) {
        // Создаем карту (если данных нет, берем размеры по умолчанию)
        const w = data.width || CONFIG.DEFAULT_MAP_SIZE;
        const h = data.height || CONFIG.DEFAULT_MAP_SIZE;
        const map = new GameMap(w, h);

        // Условия карты (режим и размер команды)
        map.mode = CONFIG.GAME_MODES.some(m => m.id === data.mode) ? data.mode : CONFIG.DEFAULT_MODE;
        let teamSize = CONFIG.TEAM_SIZES.some(t => t.id === data.teamSize)
            ? data.teamSize
            : (w >= 64 ? 'medium' : CONFIG.DEFAULT_TEAM_SIZE);
        const teamSizeObj = CONFIG.TEAM_SIZES.find(t => t.id === teamSize);
        if (w >= 64 && teamSizeObj && teamSizeObj.soldiers < 8) teamSize = 'medium';
        map.teamSize = teamSize;

        // Данные режима «Захват точки»
        if (data.capture && typeof data.capture === 'object') {
            map.capture.spawns = Array.isArray(data.capture.spawns)
                ? data.capture.spawns.filter(s => s && Number.isInteger(s.x) && Number.isInteger(s.y) &&
                    (s.team === 'LAZAR' || s.team === 'CERBER'))
                    .map(s => ({ team: s.team, x: s.x, y: s.y }))
                : [];
            map.capture.vehicleSpawns = Array.isArray(data.capture.vehicleSpawns)
                ? data.capture.vehicleSpawns.filter(s => s && Number.isInteger(s.x) && Number.isInteger(s.y) &&
                    (s.team === 'LAZAR' || s.team === 'CERBER'))
                    .map(s => ({ team: s.team, x: s.x, y: s.y }))
                : [];
            map.capture.points = Array.isArray(data.capture.points)
                ? data.capture.points.filter(p => p && Number.isInteger(p.x) && Number.isInteger(p.y))
                    .map((p, index) => ({
                        id: p.id || `cp_${index}`,
                        name: typeof p.name === 'string' && p.name.trim() ? p.name.trim() : `Точка ${index + 1}`,
                        x: p.x, y: p.y,
                        zone: Number.isFinite(p.zone) ? Math.max(1, Math.min(6, Math.round(p.zone))) : CONFIG.CAPTURE.ZONE_RADIUS
                    }))
                : [];
        }

        // 1. Восстанавливаем тайлы
        if (data.tiles && Array.isArray(data.tiles)) {
            for (let x = 0; x < w; x++) {
                for (let y = 0; y < h; y++) {
                    const cell = data.tiles[x] && data.tiles[x][y];
                    if (!cell) continue;
                    let type = cell;
                    let variant = null;
                    if (typeof cell === 'object') {
                        type = cell.type;
                        variant = Number.isInteger(cell.variant) && cell.variant >= 0 && cell.variant <= 15
                            ? cell.variant
                            : null;
                    }
                    if (TILE_TYPES[type]) {
                        map.tiles[x][y].type = type;
                        map.tiles[x][y].variant = variant;
                    }
                }
            }
        }

        // 2. Восстанавливаем юнитов
        if (data.soldiers && Array.isArray(data.soldiers)) {
            data.soldiers.forEach(sData => {
                // Проверка на наличие старых флагов
                const isVeh = sData.isVehicle === true || sData.isBtr === true;

                if (isVeh) {
                    const v = new Vehicle(sData.id || Date.now(), sData.team, sData.x, sData.y,
                        sData.vehicleType === 'BM' ? 'BM' : 'BTR');
                    map.addSoldier(v);
                } else {
                    const s = new Soldier(sData.id || Date.now(), sData.team, sData.x, sData.y);

                    // Безопасное применение класса (если класс не найден, ставим ASSAULT)
                    if (sData.classType && CLASSES[sData.classType]) {
                        s.applyClass(sData.classType);
                    } else {
                        s.applyClass('ASSAULT');
                    }

                    // Безопасное применение оружия (если не найдено, ставим AK74)
                    if (sData.weaponType && WEAPONS[sData.weaponType]) {
                        s.applyWeapon(sData.weaponType);
                    } else {
                        s.applyWeapon('AK74');
                    }

                    map.addSoldier(s);
                }
            });
        }

        return map;
    }
}
