class Editor {
    constructor(canvas) {
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d');
        this.canvas.width = SCREEN_WIDTH;
        this.canvas.height = SCREEN_HEIGHT;
        this.ctx.imageSmoothingEnabled = false;
        this.zoom = 1;
        this.minZoom = 1;
        this.maxZoom = 4;
        this.autoTiling = true;
        this.manualVariants = { ROAD: 0, TRENCH: 0 };
        this.onToolChange = null;
        this._pan = null;
        this._fitCanvas();

        this.map = new GameMap();
        this.mapName = 'Новая карта';
        this.currentTool = DEFAULT_TILE;
        this.hover = { x: -1, y: -1 };
        this.painting = false;

        this.selectedMode = CONFIG.DEFAULT_MODE;
        this.selectedSize = CONFIG.MAP_SIZES[0];
        this.selectedTeamSize = CONFIG.TEAM_SIZES[0];

        this.coordsEl = document.getElementById('coords');
        this.typeEl = document.getElementById('tile-type');
        this.nameEl = document.getElementById('map-name');

        this._bindInput();
        window.addEventListener('resize', () => this._fitCanvas());
        this.render();
    }

    setMap(map, name, mode, size, teamSize) {
        this.map = map;
        this.mapName = name;
        this.selectedMode = mode || map.mode || CONFIG.DEFAULT_MODE;
        const mapSize = CONFIG.MAP_SIZES.find(s => s.w === map.width && s.h === map.height);
        this.selectedSize = size || mapSize || CONFIG.MAP_SIZES[0];
        this.selectedTeamSize = teamSize
            || CONFIG.TEAM_SIZES.find(t => t.id === map.teamSize)
            || CONFIG.TEAM_SIZES[0];
        this.map.mode = this.selectedMode;
        this.map.teamSize = this.selectedTeamSize.id;

        this.canvas.width = map.width * CONFIG.TILE_SIZE;
        this.canvas.height = map.height * CONFIG.TILE_SIZE;
        this.zoom = 1;
        this._fitCanvas();
        const wrap = document.getElementById('editor-canvas-wrap');
        if (wrap) { wrap.scrollLeft = 0; wrap.scrollTop = 0; }

        this._updateHud();
        this.render();
    }

    setTool(type) {
        this.currentTool = type;
        if (typeof this.onToolChange === 'function') this.onToolChange(type);
    }

    canPlaceUnit(team, role) {
        const limits = this.selectedTeamSize.roles;
        if (!limits[role]) return false;
        const current = this.map.soldiers.filter(s => s.team === team && s.classType === role && !s.isVehicle).length;
        return current < limits[role];
    }

    _paint(x, y) {
        if (this.currentTool.startsWith('SOLDIER_')) {
            const parts = this.currentTool.split('_');
            const team = parts[1];
            const isBtr = parts.includes('BTR');
            const role = parts[2] || 'ASSAULT';

            const tile = this.map.getTile(x, y);
            if (!tile || !tile.passable) return;

            if (isBtr) {
                if (this.map.soldiers.filter(s => s.team === team && s.isVehicle).length >= this.selectedTeamSize.btr) return;
                const t2 = this.map.getTile(x + 1, y);
                if (!t2 || !t2.passable || this.map.getSoldierAt(x, y) || this.map.getSoldierAt(x + 1, y)) return;
                this.map.addSoldier(new Vehicle(Date.now(), team, x, y));
            } else {
                if (this.map.getSoldierAt(x, y)) return;
                if (!this.canPlaceUnit(team, role)) return;

                const s = new Soldier(Date.now(), team, x, y);
                s.applyClass(role);
                this.map.addSoldier(s);
            }
        } else {
            let variant = null;
            if ((this.currentTool === 'ROAD' || this.currentTool === 'TRENCH') && !this.autoTiling) {
                variant = this.manualVariants[this.currentTool] ?? 0;
            }
            this.map.setType(x, y, this.currentTool, variant);
        }
        this._updateHud();
        this.render();
    }

    _deleteAt(x, y) {
        const soldier = this.map.getSoldierAt(x, y);
        if (soldier) this.map.soldiers = this.map.soldiers.filter(s => s.id !== soldier.id);
        else this.map.setType(x, y, DEFAULT_TILE);
        this.render();
    }
}
