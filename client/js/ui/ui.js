const UI = {
    screens: {}, editor: null, currentMapName: null, currentPlayerTeam: null,
    currentMapData: null, distributeIndex: 0, distributeSoldiers: [], _msgTimer: null,
    currentDmUserId: null, currentDmUser: null,
    currentScreen: null, _profileReturnScreen: 'menu',
    onlineUsers: new Set(), onlineCount: 0, onlinePresenceReceived: false,
    currentProfileUserId: null, currentProfileOnline: false,
    _friendSearchRequestId: 0, _friendSearchTimer: null,
    currentTeamSize: null, communityMaps: [], communityMapFilter: 'ALL',
    selectedDistributeSoldier: null, modalResolver: null,
    selectedSetupMode: null,
    selectedSetupSize: CONFIG.MAP_SIZES[0],
    selectedSetupTeam: CONFIG.TEAM_SIZES[0],
    selectedPlayMode: 'DM',

    escapeHtml(value) {
        return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
        }[ch]));
    },

    _isMapSizeAvailable(size, team) {
        if (!size || !size.enabled) return false;
        return !size.minSoldiers || (team && team.soldiers >= size.minSoldiers);
    },

    _getMapSizeMeta(map) {
        return CONFIG.MAP_SIZES.find(s => s.w === map.width && s.h === map.height) || CONFIG.MAP_SIZES[0];
    },

    _getMapTeamSizeMeta(map) {
        let id = map.teamSize || (map.width >= 64 ? 'medium' : CONFIG.DEFAULT_TEAM_SIZE);
        let team = CONFIG.TEAM_SIZES.find(t => t.id === id) || null;
        if (map.width >= 64 && team && team.soldiers < 8) {
            team = CONFIG.TEAM_SIZES.find(t => t.soldiers >= 8) || team;
        }
        return team;
    },

    renderPlayModeSelection() {
        const dmBtn = document.getElementById('btn-play-mode-dm');
        const rttBtn = document.getElementById('btn-play-mode-rtt');
        const note = document.getElementById('play-mode-note');
        if (dmBtn) dmBtn.classList.toggle('active', this.selectedPlayMode === 'DM');
        if (rttBtn) rttBtn.classList.toggle('active', this.selectedPlayMode === 'RTT');
        if (note) {
            const isCapture = this.currentMapData && this.currentMapData.mode === 'CAPTURE';
            if (isCapture) {
                note.textContent = this.selectedPlayMode === 'RTT'
                    ? 'Захват точек в реальном времени: ИИ идёт к точкам, возрождения по таймеру.'
                    : 'Захват точек: ходы пошаговые, но захват и таймеры идут в реальном времени.';
            } else {
                note.textContent = this.selectedPlayMode === 'RTT'
                    ? 'Экспериментальный дезматч в реальном времени. Использует обычные карты DM.'
                    : 'Обычный пошаговый дезматч.';
            }
        }
    }
};
