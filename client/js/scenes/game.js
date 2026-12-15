class Game {
    constructor(canvas, mapData, playerTeam, teamSize, mode = 'DM') {
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d');

        const viewWidth = Math.min(mapData.width * CONFIG.TILE_SIZE, SCREEN_WIDTH);
        const viewHeight = Math.min(mapData.height * CONFIG.TILE_SIZE, SCREEN_HEIGHT);
        this.canvas.width = viewWidth;
        this.canvas.height = viewHeight;
        this.canvas.style.width = this.canvas.width + 'px';
        this.canvas.style.height = this.canvas.height + 'px';
        this.canvas.style.display = 'block';

        this.zoom = 1.0;
        this.cameraX = 0;
        this.cameraY = 0;
        this.isDragging = false;
        this.lastMouseX = 0;
        this.lastMouseY = 0;
        this.keys = { w: false, a: false, s: false, d: false };

        this.map = mapData;
        this.playerTeam = playerTeam;
        this.enemyTeam = playerTeam === 'LAZAR' ? 'CERBER' : 'LAZAR';
        this.teamSize = teamSize;
        this.mode = mode;
        this.isRtt = mode === 'RTT';
        this.isCaptureMode = this.map.mode === 'CAPTURE';

        this.turn = 1;
        this.phase = this.isRtt ? 'RTT' : 'PLAYER';
        this.selectedSoldier = null;
        this.actionMode = 'MOVE';
        this.visibleEnemies = new Set();
        this.hover = { x: -1, y: -1 };
        this.tempVisibleTiles = new Map();

        this.effects = [];
        this.burningWrecks = [];
        this.wrecks = [];

        if (this.isRtt) {
            this.selectedUnits = [];
            this.rttElapsed = 0;
            this._rttVisibilityTimer = 0;
            this._rttMoraleTimer = 0;
            this._rttSelectionStart = null;
            this._rttSelectionBox = null;
            this._rttMoveMarkers = [];
            this._rttMoveMarkerId = 0;
            this.aiVisibleEnemies = new Set();
            this._initRttUnits();
        }

        this.currentAmbient = Assets.playRandomMenuMusic();

        this.onStateChange = () => {};
        this.onSoldierSelected = () => {};
        this.onMessage = () => {};
        this.onCaptureChange = () => {};

        if (this.isCaptureMode) {
            CaptureMode.ensureRoster(this.map, teamSize);
            this._initCaptureMode();
            if (this.isRtt) this._initRttUnits();
        }

        if (this.isRtt) this._bindRttInput();
        else this._bindInput();
        this._bindKeyboard();
        this._updateMorale();
        this._updateVisibility();

        this._lastUpdateTime = performance.now();
        this._animationFrame = requestAnimationFrame((t) => this._update(t));
    }

    destroy() {
        if (this.currentAmbient) this.currentAmbient.pause();
        window.currentGameInstance = null;
        cancelAnimationFrame(this._animationFrame);
        window.removeEventListener('keydown', this._onKeyDown);
        window.removeEventListener('keyup', this._onKeyUp);
        if (this._rttWindowMouseUp) window.removeEventListener('mouseup', this._rttWindowMouseUp);
    }

    _update(time) {
        const dt = (time - this._lastUpdateTime) / 1000;
        this._lastUpdateTime = time;

        const speed = 300;
        let dx = 0, dy = 0;
        if (this.keys.w) dy -= speed * dt;
        if (this.keys.s) dy += speed * dt;
        if (this.keys.a) dx -= speed * dt;
        if (this.keys.d) dx += speed * dt;

        if (dx !== 0 || dy !== 0) {
            this.cameraX += dx / this.zoom;
            this.cameraY += dy / this.zoom;
            this._clampCamera();
        }

        let needsRender = dx !== 0 || dy !== 0;

        if (this.isRtt) {
            if (this._updateRtt(Math.min(dt, 0.1))) needsRender = true;
        }
        if (this.capture) {
            if (this._updateCapture(Math.min(dt, 0.1))) needsRender = true;
        }

        for (let i = this.effects.length - 1; i >= 0; i--) {
            const fx = this.effects[i];
            fx.update();
            if (fx.life <= 0) {
                this.effects.splice(i, 1);
            }
            needsRender = true;
        }

        for (let i = this.burningWrecks.length - 1; i >= 0; i--) {
            const fx = this.burningWrecks[i];
            fx.fire.update();
            fx.smoke.update();

            fx.timer -= dt;
            if (fx.timer <= 0) {
                this.burningWrecks.splice(i, 1);
            }
            needsRender = true;
        }

        if (needsRender) {
            this.render();
        }

        this._animationFrame = requestAnimationFrame((t) => this._update(t));
    }

    _dist(x1, y1, x2, y2) { return Math.max(Math.abs(x1 - x2), Math.abs(y1 - y2)); }
}
