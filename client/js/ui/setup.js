// Настройка карты и инструменты редактора.

Object.assign(UI, {

    renderMapSetup() {
        if (!this._isMapSizeAvailable(this.selectedSetupSize, this.selectedSetupTeam)) {
            this.selectedSetupSize = CONFIG.MAP_SIZES.find(s => s.w === CONFIG.DEFAULT_MAP_SIZE && s.h === CONFIG.DEFAULT_MAP_SIZE) || CONFIG.MAP_SIZES[0];
        }
        const modeBox = document.getElementById('mode-select');
        if(modeBox) {
            modeBox.innerHTML = '';
            CONFIG.GAME_MODES.forEach(mode => {
                const btn = document.createElement('button');
                btn.className = 'menu-btn' + (mode.id === this.selectedSetupMode ? ' active' : '') + (mode.enabled ? '' : ' disabled');
                btn.textContent = mode.label;
                if (mode.enabled) btn.onclick = () => { this.selectedSetupMode = mode.id; this.renderMapSetup(); };
                else btn.disabled = true;
                modeBox.appendChild(btn);
            });
        }
        const sizeBox = document.getElementById('size-select');
        if(sizeBox) {
            sizeBox.innerHTML = '';
            CONFIG.MAP_SIZES.forEach(size => {
                const available = this._isMapSizeAvailable(size, this.selectedSetupTeam);
                const btn = document.createElement('button');
                btn.className = 'menu-btn' + (size.w === this.selectedSetupSize.w ? ' active' : '') + (available ? '' : ' disabled');
                btn.textContent = size.label;
                if (available) btn.onclick = () => { this.selectedSetupSize = size; this.renderMapSetup(); };
                else btn.disabled = true;
                if (!available && size.minSoldiers) btn.title = `Доступно для команд от ${size.minSoldiers} солдат`;
                sizeBox.appendChild(btn);
            });
        }
        const teamBox = document.getElementById('team-select');
        if(teamBox) {
            teamBox.innerHTML = '';
            CONFIG.TEAM_SIZES.forEach(team => {
                const btn = document.createElement('button');
                btn.className = 'menu-btn' + (team.id === this.selectedSetupTeam.id ? ' active' : '') + (team.enabled ? '' : ' disabled');
                btn.textContent = team.label;
                if (team.enabled) btn.onclick = () => {
                    this.selectedSetupTeam = team;
                    if (!this._isMapSizeAvailable(this.selectedSetupSize, team)) {
                        this.selectedSetupSize = CONFIG.MAP_SIZES.find(s => s.w === CONFIG.DEFAULT_MAP_SIZE && s.h === CONFIG.DEFAULT_MAP_SIZE) || CONFIG.MAP_SIZES[0];
                    }
                    this.renderMapSetup();
                };
                else btn.disabled = true;
                teamBox.appendChild(btn);
            });
        }
    },

    _buildTools() {
        const list = document.getElementById('tool-list');
        if (!list) return;
        list.innerHTML = '';
        const baseTiles = ['GRASS', 'FOREST', 'HOUSE', 'WATER', 'ROAD', 'TRENCH'];
        baseTiles.forEach(type => {
            const def = TILE_TYPES[type];
            const btn = this._createToolButton(type, def.label, def.color);
            list.appendChild(btn);
        });
        const hr = document.createElement('hr');
        list.appendChild(hr);
        const label = document.createElement('div');
        label.style.cssText = 'font-size:12px;text-align:center;color:#888;margin:6px 0;';
        label.textContent = 'Юниты';
        list.appendChild(label);
        ['LAZAR', 'CERBER'].forEach(team => {
            const teamContainer = document.createElement('div');
            teamContainer.className = 'dropdown-container';
            const teamBtn = document.createElement('button');
            teamBtn.className = 'tool-btn dropdown-toggle';
            teamBtn.innerHTML = `<span class="swatch" style="background:${team==='LAZAR'?'#4af':'#f44'}"></span>Юниты ${TEAMS[team].name} ▾`;
            teamBtn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                const menu = teamContainer.querySelector('.dropdown-menu');
                document.querySelectorAll('.dropdown-menu').forEach(m => { if(m !== menu) m.classList.remove('show'); });
                menu.classList.toggle('show');
            });
            const teamMenu = document.createElement('div');
            teamMenu.className = 'dropdown-menu';
            ['COMMANDER', 'SCOUT', 'ASSAULT', 'MEDIC', 'BUILDER'].forEach(role => {
                const item = document.createElement('button');
                item.className = 'tool-btn dropdown-item';
                item.dataset.type = `SOLDIER_${team}_${role}`;
                item.textContent = CLASSES[role].label;
                item.onclick = (e) => {
                    e.stopPropagation();
                    teamBtn.innerHTML = `<span class="swatch" style="background:${team==='LAZAR'?'#4af':'#f44'}"></span>${CLASSES[role].label} (${TEAMS[team].name}) ▾`;
                    teamMenu.classList.remove('show');
                    document.querySelectorAll('#tool-list .tool-btn').forEach(b => b.classList.remove('active'));
                    teamBtn.classList.add('active');
                    this.editor.setTool(`SOLDIER_${team}_${role}`);
                };
                teamMenu.appendChild(item);
            });
            const btrItem = document.createElement('button');
            btrItem.className = 'tool-btn dropdown-item';
            btrItem.dataset.type = `SOLDIER_${team}_BTR`;
            btrItem.textContent = 'БТР';
            btrItem.onclick = (e) => {
                e.stopPropagation();
                teamBtn.innerHTML = `<span class="swatch" style="background:${team==='LAZAR'?'#4af':'#f44'}"></span>БТР (${TEAMS[team].name}) ▾`;
                teamMenu.classList.remove('show');
                document.querySelectorAll('#tool-list .tool-btn').forEach(b => b.classList.remove('active'));
                teamBtn.classList.add('active');
                this.editor.setTool(`SOLDIER_${team}_BTR`);
            };
            teamMenu.appendChild(btrItem);
            const bmItem = document.createElement('button');
            bmItem.className = 'tool-btn dropdown-item';
            bmItem.dataset.type = `SOLDIER_${team}_BM`;
            bmItem.textContent = 'Бронемашина';
            bmItem.onclick = (e) => {
                e.stopPropagation();
                teamBtn.innerHTML = `<span class="swatch" style="background:${team==='LAZAR'?'#4af':'#f44'}"></span>Бронемашина (${TEAMS[team].name}) ▾`;
                teamMenu.classList.remove('show');
                document.querySelectorAll('#tool-list .tool-btn').forEach(b => b.classList.remove('active'));
                teamBtn.classList.add('active');
                this.editor.setTool(`SOLDIER_${team}_BM`);
            };
            teamMenu.appendChild(bmItem);
            teamContainer.appendChild(teamBtn);
            teamContainer.appendChild(teamMenu);
            list.appendChild(teamContainer);
        });
        if (this.editor && this.editor.selectedMode === 'CAPTURE') {
            const captureHr = document.createElement('hr');
            list.appendChild(captureHr);
            const captureLabel = document.createElement('div');
            captureLabel.style.cssText = 'font-size:12px;text-align:center;color:#888;margin:6px 0;';
            captureLabel.textContent = 'Захват точки';
            list.appendChild(captureLabel);
            [
                ['CAPTURE_SPAWN', 'Возрождение команды', '#3c9'],
                ['CAPTURE_VEHICLE_SPAWN', 'Возрождение техники', '#2aa'],
                ['CAPTURE_POINT', 'Точка захвата', '#fd0']
            ].forEach(([type, label, color]) => {
                list.appendChild(this._createToolButton(type, label, color));
            });
            const hint = document.createElement('div');
            hint.style.cssText = 'font-size:10px;color:#777;text-align:center;line-height:1.3;';
            hint.textContent = 'ЛКМ — поставить/изменить, ПКМ — удалить';
            list.appendChild(hint);
        }
        if (!this._toolsGlobalClickBound) {
            this._toolsGlobalClickBound = true;
            document.addEventListener('click', (e) => {
                if (!e.target.closest('.dropdown-container')) {
                    document.querySelectorAll('.dropdown-menu').forEach(m => m.classList.remove('show'));
                }
            });
        }
    },

    _createToolButton(type, label, color) {
        const btn = document.createElement('button');
        btn.className = 'tool-btn' + (type === DEFAULT_TILE ? ' active' : '');
        btn.dataset.type = type;
        btn.innerHTML = `<span class="swatch" style="background:${color}"></span>${label}`;
        btn.addEventListener('click', (e) => {
            e.preventDefault();
            if (!this.editor) return;
            document.querySelectorAll('#tool-list .tool-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            this.editor.setTool(type);
        });
        return btn;
    },

    renderMapList(forGame = false) {
        const list = document.getElementById('map-list');
        if(!list) return;
        list.innerHTML = '';
        const names = Storage.listMapNames();
        if (names.length === 0) {
            list.innerHTML = '<div style="padding:20px;text-align:center;color:#666">Нет карт</div>';
            return;
        }
        names.forEach(name => {
            const item = document.createElement('div');
            item.className = 'map-item';
            item.innerHTML = `<span class="map-name">${name}</span>`;
            if (forGame) {
                item.addEventListener('click', () => {
                    const map = Storage.loadMap(name);
                    if (!map) return;
                    if (map.mode === 'CAPTURE') {
                        const teamSize = this._getMapTeamSizeMeta(map);
                        const error = CaptureMode.validate(map, teamSize);
                        if (error) {
                            this.showModal('Карта не готова', error, [{ label: 'ОК' }]);
                            return;
                        }
                    }
                    if (map.mode !== 'CAPTURE' &&
                        (!map.soldiers.some(s => s.team === 'LAZAR') || !map.soldiers.some(s => s.team === 'CERBER'))) {
                        this.showModal('Ошибка', 'На карте должны быть юниты обеих команд!', [{label: 'ОК'}]);
                        return;
                    }
                    this.currentMapName = name; this.currentMapData = map;
                    if (map.mode === 'CAPTURE') this.selectedPlayMode = 'RTT';
                    this.renderPlayModeSelection();
                    this.showScreen('teamSelect');
                });
            } else {
                const actions = document.createElement('div');
                actions.className = 'map-actions';
                const editBtn = document.createElement('button');
                editBtn.textContent = 'Изменить';
                editBtn.onclick = (e) => {
                    e.stopPropagation();
                    const m = Storage.loadMap(name);
                    if(m) this.openEditor(m, name, 'DM', CONFIG.MAP_SIZES[0], CONFIG.TEAM_SIZES[0]);
                };
                const delBtn = document.createElement('button');
                delBtn.textContent = 'Удалить';
                delBtn.onclick = async (e) => {
                    e.stopPropagation();
                    if (await this.showConfirm('Удаление', `Удалить карту «${name}»?`)) {
                        Storage.deleteMap(name);
                        this.renderMapList(false);
                    }
                };
                actions.appendChild(editBtn);
                actions.appendChild(delBtn);
                item.appendChild(actions);
            }
            list.appendChild(item);
        });
    },

    openEditor(map, name, mode, size, teamSize) {
        const resolvedMode = CONFIG.GAME_MODES.some(m => m.id === map.mode) ? map.mode : (mode || CONFIG.DEFAULT_MODE);
        const resolvedSize = this._getMapSizeMeta(map) || size || CONFIG.MAP_SIZES[0];
        const resolvedTeamSize = CONFIG.TEAM_SIZES.find(t => t.id === map.teamSize) || teamSize || CONFIG.TEAM_SIZES[0];
        this.showScreen('editor');
        this.editor.setMap(map, name, resolvedMode, resolvedSize, resolvedTeamSize);
        this._buildTools();
        document.querySelectorAll('#tool-list .tool-btn').forEach(b => b.classList.remove('active'));
        const gb = document.querySelector('#tool-list .tool-btn[data-type="GRASS"]'); if(gb) gb.classList.add('active');
        this.editor.setTool(DEFAULT_TILE);
    }
});
