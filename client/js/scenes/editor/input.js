// Ввод редактора: мышь, панорамирование и масштаб колесом.

Object.assign(Editor.prototype, {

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
});
