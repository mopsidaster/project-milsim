class GameMap {
    constructor(width = CONFIG.MAP_WIDTH, height = CONFIG.MAP_HEIGHT) {
        this.width = width;
        this.height = height;
        this.tiles = [];
        this.soldiers = []; // Здесь храним и пехоту (Soldier), и технику (Vehicle)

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

    // Учитываем ширину (для БТР, который занимает 2 клетки)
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
            soldiers: this.soldiers.map(s => ({
                id: s.id,
                team: s.team,
                x: s.x,
                y: s.y,
                classType: s.classType,
                weaponType: s.weaponType,
                isVehicle: s.isVehicle || false // Сохраняем тип юнита
            }))
        };
    }

    static fromJSON(data) {
        const map = new GameMap(data.width, data.height);

        // 1. Восстанавливаем тайлы
        for (let x = 0; x < data.width; x++) {
            for (let y = 0; y < data.height; y++) {
                if (data.tiles && data.tiles[x] && data.tiles[x][y]) {
                    map.tiles[x][y].type = data.tiles[x][y];
                }
            }
        }

        // 2. Восстанавливаем юнитов
        if (data.soldiers) {
            data.soldiers.forEach(sData => {
                // Проверка на старый формат (когда не было isVehicle, но был isBtr)
                const isVehicle = sData.isVehicle || sData.isBtr || false;

                if (isVehicle) {
                    const v = new Vehicle(sData.id, sData.team, sData.x, sData.y);
                    map.addSoldier(v);
                } else {
                    const s = new Soldier(sData.id, sData.team, sData.x, sData.y);
                    // Применяем класс и оружие, если они есть
                    if (sData.classType) s.applyClass(sData.classType);
                    if (sData.weaponType) s.applyWeapon(sData.weaponType);
                    map.addSoldier(s);
                }
            });
        }

        return map;
    }
}