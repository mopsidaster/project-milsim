class Editor {
    constructor(canvas) {
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d');
        this.canvas.width = SCREEN_WIDTH;
        this.canvas.height = SCREEN_HEIGHT;
        this.ctx.imageSmoothingEnabled = false;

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
        this.render();
    }

    setMap(map, name, mode, size, teamSize) {
        this.map = map;
        this.mapName = name;
        this.selectedMode = mode || CONFIG.DEFAULT_MODE;
        this.selectedSize = size || CONFIG.MAP_SIZES[0];
        this.selectedTeamSize = teamSize || CONFIG.TEAM_SIZES[0];

        // Обновляем размеры холста под карту
        this.canvas.width = map.width * CONFIG.TILE_SIZE;
        this.canvas.height = map.height * CONFIG.TILE_SIZE;

        this._updateHud();
        this.render();
    }

    setTool(type) { this.currentTool = type; }

    canPlaceUnit(team, role) {
        const limits = this.selectedTeamSize.roles;
        if (!limits[role]) return false;
        const current = this.map.soldiers.filter(s => s.team === team && s.classType === role && !s.isVehicle).length;
        return current < limits[role];
    }

    _bindInput() {
        const coords = (e) => {
            const rect = this.canvas.getBoundingClientRect();
            return {
                x: Math.floor((e.clientX - rect.left) / CONFIG.TILE_SIZE),
                y: Math.floor((e.clientY - rect.top) / CONFIG.TILE_SIZE)
            };
        };

        this.canvas.addEventListener('mousemove', (e) => {
            const { x, y } = coords(e);
            if (x !== this.hover.x || y !== this.hover.y) {
                this.hover = { x, y };
                if (this.painting) this._paint(x, y);
                this._updateHud();
                this.render();
            }
        });

        this.canvas.addEventListener('mouseleave', () => {
            this.hover = { x: -1, y: -1 };
            this._updateHud();
            this.render();
        });

        this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

        this.canvas.addEventListener('mousedown', (e) => {
            const { x, y } = coords(e);
            if (e.button === 2) this._deleteAt(x, y);
            else if (e.button === 0) { this.painting = true; this._paint(x, y); }
        });

        window.addEventListener('mouseup', () => { this.painting = false; });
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
            this.map.setType(x, y, this.currentTool);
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

    _updateHud() {
        const { x, y } = this.hover;
        const tile = this.map.getTile(x, y);
        const soldier = this.map.getSoldierAt(x, y);

        if (!tile) {
            this.coordsEl.textContent = '—';
            this.typeEl.textContent = '—';
        } else {
            this.coordsEl.textContent = `(${x}, ${y})`;
            if (soldier) {
                this.typeEl.textContent = soldier.isVehicle ? `БТР (${TEAMS[soldier.team].name})` : `${CLASSES[soldier.classType].label} (${TEAMS[soldier.team].name})`;
            } else {
                this.typeEl.textContent = TILE_TYPES[tile.type].label;
            }
        }
        this.nameEl.textContent = `${this.mapName} | ${this.selectedTeamSize.label}`;
    }

    render() {
        const ctx = this.ctx;
        const ts = CONFIG.TILE_SIZE;

        ctx.imageSmoothingEnabled = false;
        ctx.imageSmoothingQuality = 'high';

        ctx.fillStyle = '#000';
        ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);

        // Тайлы
        for (let x = 0; x < this.map.width; x++) {
            for (let y = 0; y < this.map.height; y++) {
                const tile = this.map.tiles[x][y];
                const spriteKey = TILE_TYPES[tile.type].sprite;
                const img = Assets.getImage(spriteKey);

                if (img) {
                    ctx.drawImage(img, x * ts, y * ts, ts, ts);
                } else {
                    ctx.fillStyle = tile.color;
                    ctx.fillRect(x * ts, y * ts, ts, ts);
                }
            }
        }

        // Сетка
        ctx.strokeStyle = CONFIG.GRID_COLOR;
        ctx.beginPath();
        for (let x = 0; x <= this.map.width; x++) { ctx.moveTo(x * ts + 0.5, 0); ctx.lineTo(x * ts + 0.5, this.map.height * ts); }
        for (let y = 0; y <= this.map.height; y++) { ctx.moveTo(0, y * ts + 0.5); ctx.lineTo(this.map.width * ts, y * ts + 0.5); }
        ctx.stroke();

        // Юниты
        this.map.soldiers.forEach(s => {
            let spriteKey;
            if (s.isVehicle) {
                spriteKey = s.team === 'LAZAR' ? 'BTR_LAZAR' : 'BTR_CERBER';
            } else {
                const tile = this.map.getTile(s.x, s.y);
                if (tile.type === 'FOREST') {
                    spriteKey = s.team === 'LAZAR' ? 'L_IN_FOREST' : 'C_IN_FOREST';
                } else if (tile.type === 'HOUSE') {
                    spriteKey = s.team === 'LAZAR' ? 'L_IN_HOUSE' : 'C_IN_HOUSE';
                } else {
                    spriteKey = s.team === 'LAZAR' ? 'LAZAR_S' : 'CERBER_S';
                }
            }

            const img = Assets.getImage(spriteKey);
            if (img) {
                const w = s.isVehicle ? ts * 2 : ts;
                ctx.drawImage(img, s.x * ts, s.y * ts, w, ts);
            } else {
                ctx.fillStyle = s.isVehicle ? '#888' : (s.team === 'LAZAR' ? '#4af' : '#f44');
                if (s.isVehicle) ctx.fillRect(s.x * ts, s.y * ts, ts * 2, ts);
                else { ctx.beginPath(); ctx.arc(s.x * ts + ts/2, s.y * ts + ts/2, ts/3, 0, Math.PI*2); ctx.fill(); }
            }

            if (s.classType === 'COMMANDER') {
                ctx.strokeStyle = '#ffd700';
                ctx.lineWidth = 2;
                ctx.strokeRect(s.x * ts + 1, s.y * ts + 1, (s.isVehicle ? ts*2 : ts) - 2, ts - 2);
            }
        });

        // Курсор
        const { x, y } = this.hover;
        if (this.map.getTile(x, y)) {
            ctx.strokeStyle = CONFIG.HOVER_COLOR;
            ctx.lineWidth = 2;
            const isBtrTool = this.currentTool.includes('BTR');
            ctx.strokeRect(x * ts + 1, y * ts + 1, (isBtrTool ? ts * 2 : ts) - 2, ts - 2);
        }
    }
}