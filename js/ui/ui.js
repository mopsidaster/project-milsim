const UI = {
    screens: {}, editor: null, currentMapName: null, currentPlayerTeam: null,
    currentMapData: null, distributeIndex: 0, distributeSoldiers: [], _msgTimer: null,
    selectedDistributeSoldier: null, rpgAssigned: false, modalResolver: null,

    selectedSetupMode: 'DM',
    selectedSetupSize: { w: 32, h: 32, label: '32×32', enabled: true },
    selectedSetupTeam: { id: 'small', soldiers: 5, btr: 1, label: '5 солдат + 1 БТР', roles: { COMMANDER: 1, SCOUT: 1, ASSAULT: 2, MEDIC: 1 } },

    init(editor) {
        window.currentUI = this;
        this.editor = editor;
        this.screens = {
            menu:        document.getElementById('screen-menu'),
            settings:    document.getElementById('screen-settings'),
            editorMenu:  document.getElementById('screen-editor-menu'),
            mapSetup:    document.getElementById('screen-map-setup'),
            maps:        document.getElementById('screen-maps'),
            editor:      document.getElementById('screen-editor'),
            teamSelect:  document.getElementById('screen-team-select'),
            distribute:  document.getElementById('screen-distribute'),
            game:        document.getElementById('screen-game')
        };

        // --- Аудио ---
        const initAudioOnce = () => {
            if (Assets.musicVolume > 0 && !Assets.currentMenuMusic) {
                Assets.currentMenuMusic = Assets.playRandomMenuMusic();
            }
            document.removeEventListener('click', initAudioOnce);
        };
        document.addEventListener('click', initAudioOnce);

        // --- Настройки ---
        const volMusic = document.getElementById('vol-music');
        const volSfx = document.getElementById('vol-sfx');
        const volUi = document.getElementById('vol-ui');
        const volMusicVal = document.getElementById('vol-music-val');
        const volSfxVal = document.getElementById('vol-sfx-val');
        const volUiVal = document.getElementById('vol-ui-val');

        volMusic.value = Assets.musicVolume;
        volSfx.value = Assets.sfxVolume;
        volUi.value = Assets.uiVolume;
        volMusicVal.textContent = Math.round(Assets.musicVolume * 100) + '%';
        volSfxVal.textContent = Math.round(Assets.sfxVolume * 100) + '%';
        volUiVal.textContent = Math.round(Assets.uiVolume * 100) + '%';

        volMusic.addEventListener('input', (e) => { Assets.setMusicVolume(parseFloat(e.target.value)); volMusicVal.textContent = Math.round(e.target.value * 100) + '%'; });
        volSfx.addEventListener('input', (e) => { Assets.setSfxVolume(parseFloat(e.target.value)); volSfxVal.textContent = Math.round(e.target.value * 100) + '%'; });
        volUi.addEventListener('input', (e) => { Assets.setUiVolume(parseFloat(e.target.value)); volUiVal.textContent = Math.round(e.target.value * 100) + '%'; });

        document.getElementById('btn-skip-track').addEventListener('click', () => { Assets.stopMusic(); Assets.currentMenuMusic = Assets.playRandomMenuMusic(); });
        document.getElementById('btn-close-settings').addEventListener('click', () => this.showScreen('menu'));

        // --- Меню ---
        document.getElementById('btn-new-game').addEventListener('click', () => {
            this.showScreen('maps');
            document.getElementById('maps-title').textContent = "Выбор карты для игры";
            this.renderMapList(true);
        });
        document.getElementById('btn-editor').addEventListener('click', () => this.showScreen('editorMenu'));
        document.getElementById('btn-settings').addEventListener('click', () => this.showScreen('settings'));

        // --- Меню редактора ---
        document.getElementById('btn-editor-new').addEventListener('click', () => { this.showScreen('mapSetup'); this.renderMapSetup(); });
        document.getElementById('btn-editor-edit').addEventListener('click', () => {
            this.showScreen('maps');
            document.getElementById('maps-title').textContent = "Выбор карты для редактирования";
            this.renderMapList(false);
        });
        document.getElementById('btn-editor-back').addEventListener('click', () => this.showScreen('menu'));

        // --- Параметры новой карты ---
        document.getElementById('btn-cancel-map-setup').addEventListener('click', () => this.showScreen('editorMenu'));
        document.getElementById('btn-confirm-map-setup').addEventListener('click', () => {
            const name = prompt('Название новой карты:', 'Карта ' + (Storage.listMapNames().length + 1));
            if (!name || Storage.hasMap(name)) return;
            const map = new GameMap(this.selectedSetupSize.w, this.selectedSetupSize.h);
            this.openEditor(map, name, this.selectedSetupMode, this.selectedSetupSize, this.selectedSetupTeam);
        });

        // --- Список карт ---
        document.getElementById('btn-create-map').addEventListener('click', () => { this.showScreen('mapSetup'); this.renderMapSetup(); });
        document.getElementById('btn-back-to-menu').addEventListener('click', () => this.showScreen('editorMenu'));

        // --- Редактор ---
        document.getElementById('btn-save-map').addEventListener('click', () => {
            Storage.saveMap(this.editor.mapName, this.editor.map);
            this.showModal('Успех', 'Карта сохранена!', [{ label: 'ОК' }]);
        });
        document.getElementById('btn-export-map').addEventListener('click', () => { if (this.editor) Storage.exportMap(this.editor.map); });

        const fileInput = document.getElementById('import-map-file');
        document.getElementById('btn-import-map').addEventListener('click', () => fileInput.click());
        fileInput.addEventListener('change', (e) => {
            if (e.target.files.length > 0) {
                Storage.importMap(e.target.files[0], (map) => this.openEditor(map, 'Импорт', 'DM', CONFIG.MAP_SIZES[0], CONFIG.TEAM_SIZES[0]));
            }
            fileInput.value = '';
        });
        document.getElementById('btn-exit-editor').addEventListener('click', () => this.showScreen('editorMenu'));

        // --- Распределение и игра (Эти обработчики критически важны для зума и выбора) ---
        document.getElementById('btn-team-lazar').addEventListener('click', () => this.startDistribute('LAZAR'));
        document.getElementById('btn-team-cerber').addEventListener('click', () => this.startDistribute('CERBER'));
        document.getElementById('btn-back-from-team').addEventListener('click', () => this.showScreen('maps'));

        document.getElementById('btn-finish-distribute').addEventListener('click', () => this.finishDistribute());
        document.getElementById('btn-cancel-distribute').addEventListener('click', () => this.showScreen('menu'));

        document.getElementById('btn-end-turn').addEventListener('click', () => { if (window.currentGameInstance) window.currentGameInstance.endPlayerTurn(); });
        document.getElementById('btn-reset-camera').addEventListener('click', () => { if (window.currentGameInstance) window.currentGameInstance.resetCamera(); });

        document.getElementById('btn-quit-game').addEventListener('click', async () => {
            if (await this.showConfirm('Сдаться?', 'Вы уверены, что хотите выйти в меню?')) {
                if (window.currentGameInstance) window.currentGameInstance.destroy();
                this.showScreen('menu');
            }
        });

        document.getElementById('btn-overlay-menu').addEventListener('click', () => {
            document.getElementById('game-overlay').classList.remove('active');
            if (window.currentGameInstance) window.currentGameInstance.destroy();
            this.showScreen('menu');
        });

        document.querySelectorAll('.action-btn').forEach(btn => {
            btn.addEventListener('click', () => { if (window.currentGameInstance) window.currentGameInstance.setActionMode(btn.dataset.action); });
        });

        document.getElementById('modal-overlay').addEventListener('click', (e) => {
            if (e.target.id === 'modal-overlay' && this.modalResolver) {
                this.modalResolver(false);
                this.hideModal();
            }
        });

        this._buildTools();
    },

    renderMapSetup() {
        const modeBox = document.getElementById('mode-select');
        modeBox.innerHTML = '';
        CONFIG.GAME_MODES.forEach(mode => {
            const btn = document.createElement('button');
            btn.className = 'menu-btn' + (mode.id === this.selectedSetupMode ? ' active' : '') + (mode.enabled ? '' : ' disabled');
            btn.textContent = mode.label;
            if (mode.enabled) btn.onclick = () => { this.selectedSetupMode = mode.id; this.renderMapSetup(); };
            else btn.disabled = true;
            modeBox.appendChild(btn);
        });

        const sizeBox = document.getElementById('size-select');
        sizeBox.innerHTML = '';
        CONFIG.MAP_SIZES.forEach(size => {
            const btn = document.createElement('button');
            btn.className = 'menu-btn' + (size.w === this.selectedSetupSize.w ? ' active' : '') + (size.enabled ? '' : ' disabled');
            btn.textContent = size.label;
            if (size.enabled) btn.onclick = () => { this.selectedSetupSize = size; this.renderMapSetup(); };
            else btn.disabled = true;
            sizeBox.appendChild(btn);
        });

        const teamBox = document.getElementById('team-select');
        teamBox.innerHTML = '';
        CONFIG.TEAM_SIZES.forEach(team => {
            const btn = document.createElement('button');
            btn.className = 'menu-btn' + (team.id === this.selectedSetupTeam.id ? ' active' : '') + (team.enabled ? '' : ' disabled');
            btn.textContent = team.label;
            if (team.enabled) btn.onclick = () => { this.selectedSetupTeam = team; this.renderMapSetup(); };
            else btn.disabled = true;
            teamBox.appendChild(btn);
        });
    },

    _buildTools() {
        const list = document.getElementById('tool-list');
        if (!list) return;
        list.innerHTML = '';

        const baseTiles = ['GRASS', 'FOREST', 'HOUSE', 'WATER'];
        baseTiles.forEach(type => {
            const def = TILE_TYPES[type];
            const btn = this._createToolButton(type, def.label, def.color);
            list.appendChild(btn);
        });

        const roadContainer = document.createElement('div');
        roadContainer.className = 'dropdown-container';
        const roadBtn = document.createElement('button');
        roadBtn.className = 'tool-btn dropdown-toggle';
        roadBtn.innerHTML = `<span class="swatch" style="background:#888"></span>Дороги ▾`;
        let currentRoadType = 'ROAD1';
        this.editor.setTool(currentRoadType);

        roadBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            const menu = roadContainer.querySelector('.dropdown-menu');
            document.querySelectorAll('.dropdown-menu').forEach(m => { if(m !== menu) m.classList.remove('show'); });
            menu.classList.toggle('show');
        });

        const roadMenu = document.createElement('div');
        roadMenu.className = 'dropdown-menu';
        ['ROAD1', 'ROAD2', 'ROAD_R1', 'ROAD_R2', 'ROAD_R3', 'ROAD_R4', 'ROAD_C'].forEach(type => {
            const def = TILE_TYPES[type];
            const item = document.createElement('button');
            item.className = 'tool-btn dropdown-item';
            item.innerHTML = `<span class="swatch" style="background:#888"></span>${def.label}`;
            item.onclick = (e) => {
                e.stopPropagation();
                currentRoadType = type;
                roadBtn.innerHTML = `<span class="swatch" style="background:#888"></span>${def.label} ▾`;
                roadMenu.classList.remove('show');
                document.querySelectorAll('#tool-list .tool-btn').forEach(b => b.classList.remove('active'));
                roadBtn.classList.add('active');
                this.editor.setTool(type);
            };
            roadMenu.appendChild(item);
        });

        roadContainer.appendChild(roadBtn);
        roadContainer.appendChild(roadMenu);
        list.appendChild(roadContainer);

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

            ['COMMANDER', 'SCOUT', 'ASSAULT', 'MEDIC'].forEach(role => {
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

            teamContainer.appendChild(teamBtn);
            teamContainer.appendChild(teamMenu);
            list.appendChild(teamContainer);
        });

        document.addEventListener('click', (e) => {
            if (!e.target.closest('.dropdown-container')) {
                document.querySelectorAll('.dropdown-menu').forEach(m => m.classList.remove('show'));
            }
        });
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
                    if (!map.soldiers.some(s => s.team === 'LAZAR') || !map.soldiers.some(s => s.team === 'CERBER')) {
                        this.showModal('Ошибка', 'На карте должны быть юниты обеих команд!', [{label: 'ОК'}]);
                        return;
                    }
                    this.currentMapName = name; this.currentMapData = map;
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
        this.showScreen('editor');
        this.editor.setMap(map, name, mode, size, teamSize);
        document.querySelectorAll('#tool-list .tool-btn').forEach(b => b.classList.remove('active'));
        const gb = document.querySelector('#tool-list .tool-btn[data-type="GRASS"]'); if(gb) gb.classList.add('active');
        this.editor.setTool(DEFAULT_TILE);
    },

    startDistribute(team) {
        this.currentPlayerTeam = team;
        const enemyTeam = team === 'LAZAR' ? 'CERBER' : 'LAZAR';
        this.currentMapData = Storage.loadMap(this.currentMapName);

        const teamSize = this.editor.selectedTeamSize || CONFIG.TEAM_SIZES[0];
        const roles = teamSize.roles;

        this.distributeSoldiers = this.currentMapData.soldiers.filter(s => s.team === team && !s.isVehicle);
        this.selectedDistributeSoldier = null;
        this.rpgAssigned = false;

        this.distributeSoldiers.forEach(s => {
            s.weaponType = 'AK74';
            s.classType = 'ASSAULT';
        });

        const enemies = this.currentMapData.soldiers.filter(s => s.team === enemyTeam && !s.isVehicle);
        const classes = Object.keys(CLASSES).filter(c => c !== 'COMMANDER');
        const weapons = ['AK74', 'MOSIN', 'MP5'];
        let enemyRpg = false;
        enemies.forEach(e => {
            e.applyClass(classes[Math.floor(Math.random() * classes.length)]);
            if (!enemyRpg && Math.random() > 0.7) {
                e.applyWeapon('RPG7');
                enemyRpg = true;
            } else {
                e.applyWeapon(weapons[Math.floor(Math.random() * weapons.length)]);
            }
        });

        this.showScreen('distribute');
        this.renderDistributeUI();
    },

    renderDistributeUI() {
        const body = document.getElementById('distribute-body');
        body.innerHTML = '';
        const controls = document.getElementById('distribute-controls');
        controls.classList.remove('visible');

        const teamSize = this.editor.selectedTeamSize || CONFIG.TEAM_SIZES[0];
        const limits = teamSize.roles;

        this.distributeSoldiers.forEach((s, index) => {
            const card = document.createElement('div');
            card.className = 'soldier-card' + (this.selectedDistributeSoldier === s ? ' active' : '');
            const isReady = s.classType && s.weaponType;

            card.innerHTML = `
                <img src="assets/soldiers/${s.team.toLowerCase()}-s.png" alt="Soldier">
                <div class="soldier-name">Солдат ${index + 1}</div>
                <div class="soldier-status ${isReady ? 'ready' : ''}">
                    ${isReady ? CLASSES[s.classType].label + ' / ' + WEAPONS[s.weaponType].name : 'Не настроен'}
                </div>
            `;

            card.addEventListener('click', () => {
                this.selectedDistributeSoldier = s;
                this.renderDistributeUI();
            });
            body.appendChild(card);
        });

        if (this.selectedDistributeSoldier) {
            controls.classList.add('visible');
            const s = this.selectedDistributeSoldier;
            document.getElementById('distribute-controls-title').textContent =
                `Настройка: Солдат ${this.distributeSoldiers.indexOf(s) + 1}`;

            const classRow = document.getElementById('class-select-row');
            classRow.innerHTML = '';
            Object.entries(CLASSES).forEach(([key, val]) => {
                const btn = document.createElement('button');
                btn.className = 'menu-btn class-btn' + (s.classType === key ? ' active' : '');
                btn.textContent = val.label;

                const currentCount = this.distributeSoldiers.filter(sold => sold.classType === key).length;
                if (key !== s.classType && currentCount >= (limits[key] || 0)) {
                    btn.classList.add('disabled');
                }

                btn.onclick = () => {
                    if (key !== s.classType && currentCount >= (limits[key] || 0)) return;
                    s.applyClass(key);
                    this.renderDistributeUI();
                };
                classRow.appendChild(btn);
            });

            const weaponRow = document.getElementById('weapon-select-row');
            weaponRow.innerHTML = '';
            Object.entries(WEAPONS).forEach(([key, val]) => {
                const btn = document.createElement('button');
                btn.className = 'menu-btn weapon-btn' + (s.weaponType === key ? ' active' : '');
                btn.textContent = val.name;

                if (key === 'RPG7' && this.rpgAssigned && s.weaponType !== 'RPG7') btn.classList.add('disabled');

                btn.onclick = () => {
                    if (key === 'RPG7' && this.rpgAssigned && s.weaponType !== 'RPG7') return;
                    if (key === 'RPG7') this.rpgAssigned = true;
                    else if (s.weaponType === 'RPG7') this.rpgAssigned = false;
                    s.applyWeapon(key);
                    this.renderDistributeUI();
                };
                weaponRow.appendChild(btn);
            });
        }

        const allReady = this.distributeSoldiers.every(s => s.classType && s.weaponType);
        document.getElementById('btn-finish-distribute').style.display = allReady ? 'block' : 'none';
    },

    finishDistribute() {
        this.showScreen('game');
        const teamSize = this.editor.selectedTeamSize || CONFIG.TEAM_SIZES[0];
        const game = new Game(document.getElementById('game-canvas'), this.currentMapData, this.currentPlayerTeam, teamSize);
        window.currentGameInstance = game;
        game.onStateChange = () => this.renderGameState(game);
        game.onSoldierSelected = (s) => this.renderSoldierInfo(s);
        game.onMessage = (msg) => this.showMessage(msg);
        this.renderGameState(game);
        this.renderSoldierInfo(null);
    },

    renderGameState(game) {
        const turnInfo = document.getElementById('turn-info');
        const actionBtns = document.querySelectorAll('.action-btn');
        if (game.phase === 'GAME_OVER') {
            turnInfo.textContent = 'Игра завершена';
            actionBtns.forEach(b => b.disabled = true); return;
        }
        turnInfo.textContent = `Ход ${game.turn} • ${game.phase === 'PLAYER' ? 'Ваш ход' : 'Ход врага'}`;

        actionBtns.forEach(b => {
            b.classList.toggle('active', b.dataset.action === game.actionMode);
            b.disabled = !game.selectedSoldier || game.phase !== 'PLAYER';
        });

        const s = game.selectedSoldier;
        const healBtn = document.getElementById('btn-action-heal');
        const binocBtn = document.getElementById('btn-action-binoc');
        const enterBtn = document.getElementById('btn-action-enter');
        const exitBtn = document.getElementById('btn-action-exit');

        healBtn.style.display = (s && s.classType === 'MEDIC') ? 'block' : 'none';
        binocBtn.style.display = (s && s.classType === 'SCOUT') ? 'block' : 'none';
        enterBtn.style.display = (s && !s.isVehicle) ? 'block' : 'none';
        exitBtn.style.display = (s && s.isVehicle && s.passengers.length > 0) ? 'block' : 'none';

        if (s) {
            if(healBtn.style.display !== 'none') healBtn.disabled = !s.hasMedicCharge;
            if(binocBtn.style.display !== 'none') binocBtn.disabled = s.binocularUses <= 0;
        }
        document.getElementById('btn-end-turn').disabled = game.phase !== 'PLAYER';
    },

    renderSoldierInfo(s) {
        const box = document.getElementById('soldier-info');
        if (!s) { box.innerHTML = '<div class="info-empty">Выберите юнита</div>'; return; }
        const isEnemy = window.currentGameInstance && s.team !== window.currentGameInstance.playerTeam;

        if (s.isVehicle) {
            box.innerHTML = `
                <div class="info-title" style="color:${isEnemy ? '#f88' : '#9f9'}">${isEnemy ? 'ВРАЖЕСКИЙ БТР' : 'ВАШ БТР'}</div>
                <div class="info-line"><span class="label">HP:</span><span class="value">${s.hp} / ${s.maxHp}</span></div>
                <div class="info-line"><span class="label">Броня:</span><span class="value">${s.armor} / ${s.maxArmor}</span></div>
                <div class="info-line"><span class="label">Пассажиры:</span><span class="value">${s.passengers.length}</span></div>
                <hr style="border-color:#333; margin:4px 0;">
                <div class="info-line"><span class="label">Шаги:</span><span class="value">${s.movePointsLeft}</span></div>
                <div class="info-line"><span class="label">Выстрелы:</span><span class="value">${s.shotsLeft} / 1</span></div>
            `;
            return;
        }

        const weapon = WEAPONS[s.weaponType];
        const cls = CLASSES[s.classType];
        const moraleBonus = (s.maxHp > s.baseMaxHp) ? ` (+${s.maxHp - s.baseMaxHp})` : '';

        box.innerHTML = `
            <div class="info-title" style="color:${isEnemy ? '#f88' : '#9f9'}">${isEnemy ? 'ПРОТИВНИК' : 'ВАШ СОЛДАТ'}</div>
            <div class="info-line"><span class="label">Класс:</span><span class="value" style="${s.classType==='COMMANDER'?'color:#ffd700;':''}">${cls.label}</span></div>
            <div class="info-line"><span class="label">Оружие:</span><span class="value">${weapon.name}</span></div>
            <div class="info-line"><span class="label">HP:</span><span class="value">${s.hp} / ${s.maxHp}${moraleBonus}</span></div>
            <div class="info-line"><span class="label">Броня:</span><span class="value">${s.armor} / ${s.maxArmor}${moraleBonus}</span></div>
            <hr style="border-color:#333; margin:4px 0;">
            <div class="info-line"><span class="label">Шаги:</span><span class="value">${s.movePointsLeft} / ${CONFIG.MOVE_POINTS}</span></div>
            <div class="info-line"><span class="label">Выстрелы:</span><span class="value">${s.shotsLeft} / ${CONFIG.SHOTS_PER_TURN}</span></div>
            ${s.classType === 'SCOUT' ? `<div class="info-line"><span class="label">Бинокль:</span><span class="value">${s.binocularUses} / ${CONFIG.BINOCULAR_USES}</span></div>` : ''}
        `;
    },

    showMessage(msg) {
        const consoleBox = document.getElementById('console-log');
        if (!consoleBox) return;
        const el = document.createElement('div');
        el.className = 'console-msg';
        el.textContent = `> ${msg}`;
        consoleBox.appendChild(el);
        setTimeout(() => { el.remove(); }, 3000);
    },

    showModal(title, text, buttons) {
        document.getElementById('modal-title').textContent = title;
        document.getElementById('modal-text').textContent = text;
        const btnContainer = document.getElementById('modal-buttons');
        btnContainer.innerHTML = '';
        buttons.forEach(b => {
            const btn = document.createElement('button');
            btn.className = 'menu-btn ' + (b.class || '');
            btn.textContent = b.label;
            btn.onclick = () => { if (b.onClick) b.onClick(); this.hideModal(); };
            btnContainer.appendChild(btn);
        });
        document.getElementById('modal-overlay').classList.add('active');
    },

    hideModal() {
        document.getElementById('modal-overlay').classList.remove('active');
        this.modalResolver = null;
    },

    showConfirm(title, text) {
        return new Promise((resolve) => {
            this.modalResolver = resolve;
            this.showModal(title, text, [
                { label: 'Да', class: 'modal-btn-danger', onClick: () => resolve(true) },
                { label: 'Отмена', class: 'secondary', onClick: () => resolve(false) }
            ]);
        });
    },

    showGameOver(win) {
        const overlay = document.getElementById('game-overlay');
        const title = document.getElementById('overlay-title');
        const desc = document.getElementById('overlay-desc');
        if (win) { title.textContent = 'ПОБЕДА'; title.style.color = '#9f9'; desc.textContent = 'Вражеская команда уничтожена.'; }
        else { title.textContent = 'ПОРАЖЕНИЕ'; title.style.color = '#f88'; desc.textContent = 'Ваша команда уничтожена.'; }
        overlay.classList.add('active');
    },

    showScreen(key) {
        Object.values(this.screens).forEach(s => s.classList.remove('active'));
        if (this.screens[key]) this.screens[key].classList.add('active');
    }
};