// Раздел «Сообщество» и карты сообщества.

Object.assign(UI, {

    switchCommunityTab(tabName) {
        document.querySelectorAll('.community-tab').forEach(t => t.classList.remove('active'));
        const tabBtn = document.querySelector(`.community-tab[data-tab="${tabName}"]`);
        if (tabBtn) tabBtn.classList.add('active');
        document.querySelectorAll('.community-tab-content').forEach(c => c.classList.remove('active'));
        const content = document.getElementById(`community-tab-${tabName}`);
        if (content) content.classList.add('active');
        if (tabName === 'friends') {
            this.loadFriends();
            const input = document.getElementById('friend-search-input');
            this.loadPlayersList(input ? input.value.trim() : '');
        }
        if (tabName === 'maps') this.loadCommunityMaps();
        if (tabName === 'messages') this.loadConversations();
    },

    async loadCommunityMaps() {
        const list = document.getElementById('community-maps-list');
        if(!list) return;
        list.innerHTML = 'Загрузка...';
        const filterBox = document.getElementById('community-map-filters');
        if(filterBox) filterBox.innerHTML = '';
        try {
            const maps = await API.getCommunityMaps();
            this.communityMaps = maps;
            this.renderCommunityMapFilters();
            this.renderCommunityMaps();
        } catch (e) {
            list.innerHTML = `<div style="color:#f44">Ошибка: ${this.escapeHtml(e.message)}</div>`;
        }
    },

    _getModeLabel(modeId) {
        const mode = CONFIG.GAME_MODES.find(m => m.id === modeId);
        return mode ? mode.label : (modeId || CONFIG.DEFAULT_MODE);
    },

    renderCommunityMapFilters() {
        const box = document.getElementById('community-map-filters');
        if (!box) return;
        if (!this.communityMaps.length) { box.innerHTML = ''; return; }
        const counts = {};
        this.communityMaps.forEach(m => {
            const id = m.mode || CONFIG.DEFAULT_MODE;
            counts[id] = (counts[id] || 0) + 1;
        });
        const options = [{ id: 'ALL', label: 'Все режимы', count: this.communityMaps.length }];
        CONFIG.GAME_MODES.forEach(mode => options.push({ id: mode.id, label: mode.label, count: counts[mode.id] || 0 }));
        Object.keys(counts).forEach(id => {
            if (!CONFIG.GAME_MODES.some(mode => mode.id === id)) options.push({ id, label: id, count: counts[id] });
        });
        if (!options.some(opt => opt.id === this.communityMapFilter)) this.communityMapFilter = 'ALL';

        box.innerHTML = '';
        options.forEach(opt => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'menu-btn secondary' + (this.communityMapFilter === opt.id ? ' active' : '');
            btn.style.cssText = 'width:auto; padding:5px 10px; font-size:12px;';
            btn.textContent = `${opt.label} (${opt.count})`;
            btn.onclick = () => {
                this.communityMapFilter = opt.id;
                this.renderCommunityMapFilters();
                this.renderCommunityMaps();
            };
            box.appendChild(btn);
        });
    },

    renderCommunityMaps() {
        const list = document.getElementById('community-maps-list');
        if (!list) return;
        if (!this.communityMaps.length) {
            list.innerHTML = '<div style="color:#666; padding:20px;">Карт пока нет</div>';
            return;
        }
        const maps = this.communityMaps.filter(m =>
            this.communityMapFilter === 'ALL' || (m.mode || CONFIG.DEFAULT_MODE) === this.communityMapFilter
        );
        if (!maps.length) {
            list.innerHTML = '<div style="color:#666; padding:20px;">Карт в выбранном режиме нет</div>';
            return;
        }
        list.innerHTML = '';
        maps.forEach(m => {
            const modeId = m.mode || CONFIG.DEFAULT_MODE;
            const sizeLabel = (m.width && m.height) ? `${m.width}×${m.height}` : null;
            const teamMeta = this._getMapTeamSizeMeta(m);
            const roleSummary = teamMeta
                ? Object.entries(teamMeta.roles || {}).map(([role, count]) => `${CLASSES[role] ? CLASSES[role].label : role} ×${count}`).join(', ')
                : '';
            const weaponSummary = teamMeta && teamMeta.weapons
                ? Object.entries(teamMeta.weapons).map(([weapon, count]) => `${WEAPONS[weapon] ? WEAPONS[weapon].name : weapon} ×${count}`).join(', ')
                : '';
            const tags = [
                `<span class="map-tag map-tag--mode">${this.escapeHtml(this._getModeLabel(modeId))}</span>`,
                sizeLabel ? `<span class="map-tag">${this.escapeHtml(sizeLabel)}</span>` : '',
                teamMeta ? `<span class="map-tag">${this.escapeHtml(teamMeta.label)}</span>` : ''
            ].join('');
            const conditions = [
                roleSummary ? `Роли: ${this.escapeHtml(roleSummary)}` : '',
                weaponSummary ? `Снаряжение: ${this.escapeHtml(weaponSummary)}` : ''
            ].filter(Boolean).join('<br>');

            const el = document.createElement('div');
            el.className = 'map-card';
            el.innerHTML = `
                <div style="font-weight:bold; color:#9f9; font-size:16px;">${this.escapeHtml(m.name)}</div>
                <div style="font-size:12px; color:#aaa; margin: 5px 0;">Автор: ${this.escapeHtml(m.author)} | Рейтинг: ${m.avg_rating ? m.avg_rating.toFixed(1) : 'Нет'}★</div>
                <div class="map-tags">${tags}</div>
                ${conditions ? `<div class="map-conditions">${conditions}</div>` : ''}
                ${m.description ? `<div style="font-size:13px; color:#ccc; margin: 8px 0; line-height:1.4; white-space:pre-wrap;">${this.escapeHtml(m.description)}</div>` : ''}
                <button class="menu-btn secondary" style="margin-top:5px; font-size:12px; padding: 4px 10px;" onclick="window.currentUI.downloadCommunityMap(${m.id})">Скачать и играть</button>
                <button class="menu-btn secondary review-btn" onclick="window.currentUI.showMapReviews(${m.id})">Отзывы</button>
            `;
            list.appendChild(el);
        });
    },

    async downloadCommunityMap(mapId) {
        try {
            const mapData = await API.getMapDetails(mapId);
            const blob = new Blob([JSON.stringify(mapData.data)], {type: 'application/json'});
            Storage.importMap(blob, (map) => {
                this.currentMapName = mapData.name;
                this.currentMapData = map;
                this.renderPlayModeSelection();
                this.showScreen('teamSelect');
            });
        } catch (e) { this.showAlert('Ошибка загрузки карты', e.message); }
    },

    async showMapReviews(mapId) {
        try {
            const reviews = await API.getMapReviews(mapId);
            let html = '<div style="text-align: left; max-height: 300px; overflow-y: auto;">';
            if (reviews.length === 0) {
                html += '<div style="color: #666;">Пока нет отзывов. Будьте первым!</div>';
            } else {
                reviews.forEach(r => {
                    html += `
                        <div style="background: #222; padding: 10px; margin-bottom: 5px; border-radius: 4px;">
                            <div style="color: #9f9; font-weight: bold;">${r.nickname} <span style="color: #ff9; float: right;">${'★'.repeat(r.rating)}</span></div>
                            <div style="font-size: 13px; margin-top: 4px;">${r.comment || 'Без комментария'}</div>
                        </div>
                    `;
                });
            }
            html += '</div>';
            html += `
                <div style="margin-top: 15px; border-top: 1px solid #444; padding-top: 15px;">
                    <h3 style="margin-bottom: 5px;">Оставить отзыв</h3>
                    <select id="review-rating" style="width: 100%; margin-bottom: 10px; padding: 8px; background: #222; color: #fff; border: 1px solid #444;">
                        <option value="5">5 ★ - Отлично</option>
                        <option value="4">4 ★ - Хорошо</option>
                        <option value="3">3 ★ - Нормально</option>
                        <option value="2">2 ★ - Плохо</option>
                        <option value="1">1 ★ - Ужасно</option>
                    </select>
                    <textarea id="review-comment" placeholder="Ваш комментарий..." style="width: 100%; height: 60px; background: #222; color: #fff; border: 1px solid #444; padding: 8px; margin-bottom: 10px; font-family: inherit;"></textarea>
                    <button id="btn-submit-review" class="menu-btn" style="width: 100%;">Отправить</button>
                </div>
            `;
            this.showModal('Отзывы о карте', html, [{ label: 'Закрыть' }]);
            const btnSubmit = document.getElementById('btn-submit-review');
            if(btnSubmit) {
                btnSubmit.onclick = async () => {
                    const ratingEl = document.getElementById('review-rating');
                    const commentEl = document.getElementById('review-comment');
                    const rating = ratingEl ? parseInt(ratingEl.value) : 5;
                    const comment = commentEl ? commentEl.value.trim() : '';
                    try {
                        await API.reviewMap(mapId, rating, comment);
                        this.hideModal();
                        this.loadCommunityMaps();
                    } catch (e) { this.showAlert('Ошибка', e.message); }
                };
            }
        } catch (e) { this.showAlert('Ошибка', e.message); }
    },

    async uploadMapToCommunity(map) {
        const result = await this.showFormModal({
            title: 'Публикация карты',
            text: 'Укажите название и описание карты для сообщества.',
            fields: [
                {
                    name: 'name',
                    label: 'Название карты',
                    type: 'text',
                    value: this.editor.mapName,
                    maxLength: 100
                },
                {
                    name: 'description',
                    label: 'Описание карты (необязательно)',
                    type: 'textarea',
                    rows: 4,
                    maxLength: 1000,
                    value: ''
                }
            ],
            okLabel: 'Опубликовать',
            validate: values => (String(values.name || '').trim() ? null : 'Укажите название карты.')
        });
        if (!result) return;
        const name = String(result.name).trim();
        const desc = String(result.description || '');
        try {
            await API.uploadMap(name, desc, map.toJSON());
            this.showModal('Успех', 'Карта успешно опубликована в Сообществе!', [{label: 'ОК'}]);
        } catch (e) { this.showAlert('Ошибка', e.message); }
    },

    _bindCommunityEvents() {
        // --- Вкладки ---
        document.querySelectorAll('.community-tab').forEach(tab => {
            tab.addEventListener('click', () => this.switchCommunityTab(tab.dataset.tab));
        });
    }
});
