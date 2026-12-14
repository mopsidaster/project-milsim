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

    _fitCanvas() {
        const maxWidth = Math.max(200, window.innerWidth - 280);
        const maxHeight = Math.max(200, window.innerHeight - 120);
        const fitScale = Math.min(1, maxWidth / this.canvas.width, maxHeight / this.canvas.height);
        const scale = fitScale * this.zoom;
        this.canvas.style.width = Math.floor(this.canvas.width * scale) + 'px';
        this.canvas.style.height = Math.floor(this.canvas.height * scale) + 'px';
        const zoomEl = document.getElementById('editor-zoom-value');
        if (zoomEl) zoomEl.textContent = Math.round(this.zoom * 100) + '%';
    }

    _setZoom(value, clientX = null, clientY = null) {
        const clamped = Math.max(this.minZoom, Math.min(this.maxZoom, value));
        if (Math.abs(clamped - this.zoom) < 0.0001) return;
        const wrap = document.getElementById('editor-canvas-wrap');
        let anchor = null;
        if (wrap && typeof wrap.getBoundingClientRect === 'function') {
            const wrapRect = wrap.getBoundingClientRect();
            const anchorX = clientX == null ? wrapRect.left + wrap.clientWidth / 2 : clientX;
            const anchorY = clientY == null ? wrapRect.top + wrap.clientHeight / 2 : clientY;
            const oldRect = this.canvas.getBoundingClientRect();
            anchor = {
                ratioX: oldRect.width ? (anchorX - oldRect.left) / oldRect.width : 0.5,
                ratioY: oldRect.height ? (anchorY - oldRect.top) / oldRect.height : 0.5,
                x: anchorX,
                y: anchorY,
                wrap
            };
        }
        this.zoom = clamped;
        this._fitCanvas();
        if (anchor) {
            const wrapRect = anchor.wrap.getBoundingClientRect();
            const newRect = this.canvas.getBoundingClientRect();
            anchor.wrap.scrollLeft = anchor.ratioX * newRect.width - (anchor.x - wrapRect.left);
            anchor.wrap.scrollTop = anchor.ratioY * newRect.height - (anchor.y - wrapRect.top);
        }
    }

    zoomIn() { this._setZoom(this.zoom * 1.25); }
    zoomOut() { this._setZoom(this.zoom / 1.25); }
    resetZoom() {
        this.zoom = 1;
        this._fitCanvas();
        const wrap = document.getElementById('editor-canvas-wrap');
        if (wrap) { wrap.scrollLeft = 0; wrap.scrollTop = 0; }
    }

    _getCanvasMetrics() {
        const rect = this.canvas.getBoundingClientRect();
        const width = this.canvas.clientWidth || rect.width;
        const height = this.canvas.clientHeight || rect.height;
        return {
            left: rect.left + (this.canvas.clientLeft || 0),
            top: rect.top + (this.canvas.clientTop || 0),
            width,
            height
        };
    }

    canPlaceUnit(team, role) {
        const limits = this.selectedTeamSize.roles;
        if (!limits[role]) return false;
        const current = this.map.soldiers.filter(s => s.team === team && s.classType === role && !s.isVehicle).length;
        return current < limits[role];
    }

    _bindInput() {
        const coords = (e) => {
            const metrics = this._getCanvasMetrics();
            const scaleX = metrics.width ? this.canvas.width / metrics.width : 1;
            const scaleY = metrics.height ? this.canvas.height / metrics.height : 1;
            return {
                x: Math.floor(((e.clientX - metrics.left) * scaleX) / CONFIG.TILE_SIZE),
                y: Math.floor(((e.clientY - metrics.top) * scaleY) / CONFIG.TILE_SIZE)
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
            if (e.button === 1) {
                const wrap = document.getElementById('editor-canvas-wrap');
                if (wrap) {
                    this._pan = { x: e.clientX, y: e.clientY, left: wrap.scrollLeft, top: wrap.scrollTop };
                    e.preventDefault();
                }
                return;
            }
            const { x, y } = coords(e);
            if (e.button === 2) this._deleteAt(x, y);
            else if (e.button === 0) { this.painting = true; this._paint(x, y); }
        });

        this.canvas.addEventListener('wheel', (e) => {
            e.preventDefault();
            const factor = e.deltaY < 0 ? 1.25 : 0.8;
            this._setZoom(this.zoom * factor, e.clientX, e.clientY);
        }, { passive: false });

        window.addEventListener('mousemove', (e) => {
            if (!this._pan) return;
            const wrap = document.getElementById('editor-canvas-wrap');
            if (!wrap) return;
            wrap.scrollLeft = this._pan.left - (e.clientX - this._pan.x);
            wrap.scrollTop = this._pan.top - (e.clientY - this._pan.y);
        });

        window.addEventListener('mouseup', () => {
            this.painting = false;
            this._pan = null;
        });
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
                this.typeEl.textContent = soldier.isTower
                    ? `Вышка (${TEAMS[soldier.team].name})`
                    : (soldier.isVehicle ? `БТР (${TEAMS[soldier.team].name})` : `${CLASSES[soldier.classType].label} (${TEAMS[soldier.team].name})`);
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

        ctx.fillStyle = '#000';
        ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);

        // Тайлы
        for (let x = 0; x < this.map.width; x++) {
            for (let y = 0; y < this.map.height; y++) {
                const tile = this.map.tiles[x][y];
                const spriteKey = tile.type === 'TRENCH'
                    ? `TRENCH_${tile.variant != null ? tile.variant : this.map.getTrenchMask(x, y)}`
                    : (typeof tile.type === 'string' && tile.type.startsWith('ROAD'))
                        ? `ROAD_${tile.variant != null ? tile.variant : this.map.getRoadMask(x, y)}`
                        : TILE_TYPES[tile.type].sprite;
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
                if (tile.type === 'FOREST') spriteKey = s.team === 'LAZAR' ? 'L_IN_FOREST' : 'C_IN_FOREST';
                else if (tile.type === 'HOUSE') spriteKey = s.team === 'LAZAR' ? 'L_IN_HOUSE' : 'C_IN_HOUSE';
                else spriteKey = s.team === 'LAZAR' ? 'LAZAR_S' : 'CERBER_S';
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
