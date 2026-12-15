// Интеграция редактора с интерфейсом.

Object.assign(UI, {

    _variantName(mask) {
        if (mask === 0) return 'Отдельный участок';
        if (mask === 5) return 'Прямая вертикальная';
        if (mask === 10) return 'Прямая горизонтальная';
        if (mask === 15) return 'Перекрёсток';
        const dirs = [];
        if (mask & 1) dirs.push('север');
        if (mask & 2) dirs.push('восток');
        if (mask & 4) dirs.push('юг');
        if (mask & 8) dirs.push('запад');
        return 'Соединения: ' + dirs.join(', ');
    },

    updateEditorVariantPanel() {
        const panel = document.getElementById('editor-manual-variants');
        const grid = document.getElementById('editor-manual-variant-grid');
        if (!panel || !grid || !this.editor) return;
        const tool = this.editor.currentTool;
        const isManualType = tool === 'ROAD' || tool === 'TRENCH';
        if (this.editor.autoTiling || !isManualType) {
            panel.style.display = 'none';
            return;
        }
        panel.style.display = 'block';
        const prefix = tool === 'ROAD' ? 'assets/tiles/road-auto-' : 'assets/tiles/trench-';
        const selected = this.editor.manualVariants[tool] ?? 0;
        grid.innerHTML = '';
        for (let mask = 0; mask < 16; mask++) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'manual-variant-btn' + (mask === selected ? ' active' : '');
            btn.title = this._variantName(mask);
            btn.setAttribute('aria-label', `${tool === 'ROAD' ? 'Дорога' : 'Окоп'}: ${this._variantName(mask)}`);
            btn.innerHTML = `<img src="${prefix}${mask}.png" alt="${mask}">`;
            btn.onclick = () => {
                this.editor.manualVariants[tool] = mask;
                this.updateEditorVariantPanel();
            };
            grid.appendChild(btn);
        }
    },

    _bindEditorEvents() {
        // --- Редактор ---
        const btnEditorNew = document.getElementById('btn-editor-new');
        if(btnEditorNew) btnEditorNew.addEventListener('click', () => {
            this.selectedSetupMode = null;
            this.showScreen('mapSetup');
            this.renderMapSetup();
        });

        const btnEditorEdit = document.getElementById('btn-editor-edit');
        if(btnEditorEdit) btnEditorEdit.addEventListener('click', () => {
            this.showScreen('maps');
            const mapsTitle = document.getElementById('maps-title');
            if(mapsTitle) mapsTitle.textContent = "Выбор карты для редактирования";
            this.renderMapList(false);
        });

        const btnEditorBack = document.getElementById('btn-editor-back');
        if(btnEditorBack) btnEditorBack.addEventListener('click', () => this.showScreen('menu'));

        const btnCancelMapSetup = document.getElementById('btn-cancel-map-setup');
        if(btnCancelMapSetup) btnCancelMapSetup.addEventListener('click', () => this.showScreen('editorMenu'));

        const btnConfirmMapSetup = document.getElementById('btn-confirm-map-setup');
        if(btnConfirmMapSetup) btnConfirmMapSetup.addEventListener('click', () => {
            if (!this.selectedSetupMode) {
                this.showAlert('Режим игры', 'Выберите режим игры перед созданием карты.');
                return;
            }
            if (!this._isMapSizeAvailable(this.selectedSetupSize, this.selectedSetupTeam)) {
                this.showAlert('Недоступный размер', 'Размер 64×64 доступен только для команд от 8 солдат и более.');
                return;
            }
            const mode = this.selectedSetupMode;
            const size = this.selectedSetupSize;
            const teamSize = this.selectedSetupTeam;
            this.showFormModal({
                title: 'Новая карта',
                text: 'Укажите название карты.',
                fields: [{
                    name: 'name',
                    label: 'Название карты',
                    type: 'text',
                    value: 'Карта ' + (Storage.listMapNames().length + 1),
                    maxLength: 80
                }],
                okLabel: 'Создать',
                validate: values => {
                    const name = String(values.name || '').trim();
                    if (!name) return 'Введите название карты.';
                    if (Storage.hasMap(name)) return 'Карта с таким названием уже существует.';
                    return null;
                }
            }).then(result => {
                if (!result) return;
                const name = String(result.name).trim();
                const map = new GameMap(size.w, size.h);
                map.mode = mode;
                map.teamSize = teamSize.id;
                this.openEditor(map, name, mode, size, teamSize);
            });
        });

        const btnCreateMap = document.getElementById('btn-create-map');
        if(btnCreateMap) btnCreateMap.addEventListener('click', () => {
            this.selectedSetupMode = null;
            this.showScreen('mapSetup');
            this.renderMapSetup();
        });

        const btnBackToMenu = document.getElementById('btn-back-to-menu');
        if(btnBackToMenu) btnBackToMenu.addEventListener('click', () => this.showScreen('editorMenu'));

        const btnSaveMap = document.getElementById('btn-save-map');
        if(btnSaveMap) btnSaveMap.addEventListener('click', () => {
            Storage.saveMap(this.editor.mapName, this.editor.map);
            this.showModal('Успех', 'Карта сохранена локально!', [{ label: 'ОК' }]);
        });

        const btnPublishMap = document.getElementById('btn-publish-map');
        if(btnPublishMap) btnPublishMap.addEventListener('click', () => {
            if (!API.user) return this.showAuthScreen();
            this.uploadMapToCommunity(this.editor.map);
        });

        const btnExportMap = document.getElementById('btn-export-map');
        if(btnExportMap) btnExportMap.addEventListener('click', () => { if (this.editor) Storage.exportMap(this.editor.map); });

        const fileInput = document.getElementById('import-map-file');
        const btnImportMap = document.getElementById('btn-import-map');
        if(btnImportMap && fileInput) {
            btnImportMap.addEventListener('click', () => fileInput.click());
            fileInput.addEventListener('change', (e) => {
                if (e.target.files.length > 0) {
                    Storage.importMap(e.target.files[0], (map) => this.openEditor(map, 'Импорт', 'DM', CONFIG.MAP_SIZES[0], CONFIG.TEAM_SIZES[0]));
                }
                fileInput.value = '';
            });
        }

        const btnExitEditor = document.getElementById('btn-exit-editor');
        if(btnExitEditor) btnExitEditor.addEventListener('click', () => this.showScreen('editorMenu'));

        const btnZoomIn = document.getElementById('btn-zoom-in');
        if(btnZoomIn) btnZoomIn.addEventListener('click', () => this.editor.zoomIn());
        const btnZoomOut = document.getElementById('btn-zoom-out');
        if(btnZoomOut) btnZoomOut.addEventListener('click', () => this.editor.zoomOut());
        const btnZoomReset = document.getElementById('btn-zoom-reset');
        if(btnZoomReset) btnZoomReset.addEventListener('click', () => this.editor.resetZoom());
        const autoTilingToggle = document.getElementById('editor-auto-tiling');
        if(autoTilingToggle) autoTilingToggle.addEventListener('change', () => {
            this.editor.autoTiling = autoTilingToggle.checked;
            this.updateEditorVariantPanel();
        });
    }
});
