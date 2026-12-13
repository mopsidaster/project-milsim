class GameMap {
    constructor(width = CONFIG.MAP_WIDTH, height = CONFIG.MAP_HEIGHT) {
        this.width = width;
        this.height = height;
        this.tiles = [];
        this.soldiers = [];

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

    setType(x, y, type) {
        const tile = this.getTile(x, y);
        if (tile) tile.type = type;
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

    toJSON() {
        return {
            width: this.width,
            height: this.height,
            tiles: this.tiles.map(col => col.map(t => t.type)),
            soldiers: this.soldiers.map(s => {
                // Сохраняем все нужные поля, включая isVehicle
                return {
                    id: s.id,
                    team: s.team,
                    x: s.x,
                    y: s.y,
                    classType: s.classType,
                    weaponType: s.weaponType,
                    isVehicle: s.isVehicle === true // Явно приводим к boolean
                };
            })
        };
    }

    static fromJSON(data) {
        // Создаем карту (если данных нет, берем размеры по умолчанию)
        const w = data.width || CONFIG.MAP_WIDTH;
        const h = data.height || CONFIG.MAP_HEIGHT;
        const map = new GameMap(w, h);

        // 1. Восстанавливаем тайлы
        if (data.tiles && Array.isArray(data.tiles)) {
            for (let x = 0; x < w; x++) {
                for (let y = 0; y < h; y++) {
                    if (data.tiles[x] && data.tiles[x][y] && TILE_TYPES[data.tiles[x][y]]) {
                        map.tiles[x][y].type = data.tiles[x][y];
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
                    const v = new Vehicle(sData.id || Date.now(), sData.team, sData.x, sData.y);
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