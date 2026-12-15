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
        if (this.currentTool === 'CAPTURE_SPAWN' ||
            this.currentTool === 'CAPTURE_VEHICLE_SPAWN' ||
            this.currentTool === 'CAPTURE_POINT') {
            this._paintCapture(x, y);
            this.painting = false;
            this._updateHud();
            this.render();
            return;
        }
        if (this.currentTool.startsWith('SOLDIER_')) {
            const parts = this.currentTool.split('_');
            const team = parts[1];
            const isBtr = parts.includes('BTR');
            const isBm = parts.includes('BM');
            const role = isBm || isBtr ? 'ASSAULT' : (parts[2] || 'ASSAULT');

            const tile = this.map.getTile(x, y);
            if (!tile || !tile.passable) return;

            if (isBtr || isBm) {
                const vehicleType = isBm ? 'BM' : 'BTR';
                const limit = vehicleType === 'BM' ? (this.selectedTeamSize.bm || 0) : (this.selectedTeamSize.btr || 0);
                const current = this.map.soldiers.filter(s => s.team === team && s.isVehicle &&
                    (s.vehicleType || 'BTR') === vehicleType).length;
                if (current >= limit) return;
                const t2 = this.map.getTile(x + 1, y);
                if (!t2 || !t2.passable || this.map.getSoldierAt(x, y) || this.map.getSoldierAt(x + 1, y)) return;
                this.map.addSoldier(new Vehicle(CaptureMode._nextId(), team, x, y, vehicleType));
            } else {
                if (this.map.getSoldierAt(x, y)) return;
                if (!this.canPlaceUnit(team, role)) return;

                const s = new Soldier(CaptureMode._nextId(), team, x, y);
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
        const capture = CaptureMode.ensure(this.map);
        for (const list of [capture.points, capture.spawns, capture.vehicleSpawns]) {
            const idx = list.findIndex(m => m.x === x && m.y === y);
            if (idx >= 0) {
                list.splice(idx, 1);
                this._updateHud();
                this.render();
                return;
            }
        }
        const soldier = this.map.getSoldierAt(x, y);
        if (soldier) this.map.soldiers = this.map.soldiers.filter(s => s.id !== soldier.id);
        else this.map.setType(x, y, DEFAULT_TILE);
        this._updateHud();
        this.render();
    }

    _paintCapture(x, y) {
        if (this.selectedMode !== 'CAPTURE') return;
        const ui = window.currentUI;
        if (!ui || typeof ui.showFormModal !== 'function') return;
        const capture = CaptureMode.ensure(this.map);
        const tile = this.map.getTile(x, y);
        if (!tile) return;

        if (this.currentTool === 'CAPTURE_SPAWN' || this.currentTool === 'CAPTURE_VEHICLE_SPAWN') {
            const isVehicle = this.currentTool === 'CAPTURE_VEHICLE_SPAWN';
            if (!tile.passable) return;
            if (isVehicle) {
                const t2 = this.map.getTile(x + 1, y);
                if (!t2 || !t2.passable) {
                    ui.showAlert('Возрождение техники', 'Для техники нужны две проходимые клетки подряд.');
                    return;
                }
            }
            const list = isVehicle ? capture.vehicleSpawns : capture.spawns;
            const existing = list.find(s => s.x === x && s.y === y);
            ui.showFormModal({
                title: isVehicle ? 'Возрождение техники' : 'Возрождение команды',
                text: `Клетка (${x}, ${y})`,
                fields: [{
                    name: 'team',
                    label: 'Команда',
                    type: 'select',
                    value: existing ? existing.team : 'LAZAR',
                    options: [
                        { value: 'LAZAR', label: TEAMS.LAZAR.name },
                        { value: 'CERBER', label: TEAMS.CERBER.name }
                    ]
                }],
                okLabel: 'Сохранить'
            }).then(result => {
                if (!result || !result.team) return;
                for (let i = list.length - 1; i >= 0; i--) {
                    if (list[i].x === x && list[i].y === y) list.splice(i, 1);
                }
                list.push({ team: result.team, x, y });
                this._updateHud();
                this.render();
            });
            return;
        }

        if (this.currentTool === 'CAPTURE_POINT') {
            const existing = capture.points.find(p => p.x === x && p.y === y);
            const maxPoints = (CONFIG.CAPTURE && CONFIG.CAPTURE.MAX_POINTS_32) || 1;
            if (!existing && this.map.width <= 32 && this.map.height <= 32 && capture.points.length >= maxPoints) {
                ui.showAlert('Захват точки', `Для карты ${this.map.width}×${this.map.height} можно поставить только ${maxPoints} точку захвата.`);
                return;
            }
            ui.showFormModal({
                title: existing ? 'Точка захвата' : 'Новая точка захвата',
                text: `Клетка (${x}, ${y})`,
                fields: [
                    {
                        name: 'name',
                        label: 'Название',
                        type: 'text',
                        value: existing ? existing.name : `Точка ${capture.points.length + 1}`,
                        maxLength: 60
                    },
                    {
                        name: 'zone',
                        label: 'Радиус зоны (клеток, 1–6)',
                        type: 'number',
                        min: 1,
                        max: 6,
                        value: existing ? existing.zone : ((CONFIG.CAPTURE && CONFIG.CAPTURE.ZONE_RADIUS) || 2)
                    }
                ],
                okLabel: 'Сохранить',
                validate: values => {
                    if (!String(values.name || '').trim()) return 'Укажите название точки.';
                    const zone = parseInt(values.zone, 10);
                    if (!Number.isFinite(zone) || zone < 1 || zone > 6) return 'Радиус зоны должен быть от 1 до 6.';
                    return null;
                }
            }).then(result => {
                if (!result) return;
                const name = String(result.name).trim();
                const zone = Math.max(1, Math.min(6, parseInt(result.zone, 10)));
                if (existing) {
                    existing.name = name;
                    existing.zone = zone;
                } else {
                    capture.points.push({ id: `cp_${Date.now()}_${capture.points.length}`, name, x, y, zone });
                }
                this._updateHud();
                this.render();
            });
        }
    }
}
