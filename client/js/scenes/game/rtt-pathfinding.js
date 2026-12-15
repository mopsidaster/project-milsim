// RTT: поиск пути (A*) и проверка проходимости.

Object.assign(Game.prototype, {

    _rttHeapPush(heap, node) {
        heap.push(node);
        let i = heap.length - 1;
        while (i > 0) {
            const p = (i - 1) >> 1;
            if (heap[p].f <= node.f) break;
            heap[i] = heap[p];
            i = p;
        }
        heap[i] = node;
    },

    _rttHeapPop(heap) {
        const root = heap[0];
        const last = heap.pop();
        if (heap.length === 0) return root;
        let i = 0;
        while (true) {
            const left = i * 2 + 1;
            const right = left + 1;
            if (left >= heap.length) break;
            const child = (right < heap.length && heap[right].f < heap[left].f) ? right : left;
            if (heap[child].f >= last.f) break;
            heap[i] = heap[child];
            i = child;
        }
        heap[i] = last;
        return root;
    },

    // A* по сетке. Занятость юнитов не учитывается — она проверяется
    // при каждом шаге, чтобы отряды не «застревали» в пробках приказа.
    _rttFindPath(unit, goalX, goalY, options = {}) {
        const startX = unit.x;
        const startY = unit.y;
        const goalFn = options.goalFn || ((x, y) => x === goalX && y === goalY);
        const heuristicX = options.heuristicX != null ? options.heuristicX : goalX;
        const heuristicY = options.heuristicY != null ? options.heuristicY : goalY;
        if (goalFn(startX, startY)) return [];
        if (!this._rttNodeValid(unit, startX, startY)) return null;

        const directions = [
            [0, -1, 1], [1, 0, 1], [0, 1, 1], [-1, 0, 1],
            [1, -1, Math.SQRT2], [1, 1, Math.SQRT2],
            [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]
        ];
        const key = (x, y) => `${x},${y}`;
        const heuristic = (x, y) => {
            const dx = Math.abs(x - heuristicX);
            const dy = Math.abs(y - heuristicY);
            return Math.max(dx, dy) + (Math.SQRT2 - 1) * Math.min(dx, dy);
        };
        const startKey = key(startX, startY);
        const open = [];
        const gScore = new Map([[startKey, 0]]);
        const cameFrom = new Map();
        const closed = new Set();
        this._rttHeapPush(open, {
            x: startX, y: startY, g: 0, f: heuristic(startX, startY)
        });
        let iterations = 0;

        while (open.length) {
            if (++iterations > 16000) break;
            const cur = this._rttHeapPop(open);
            const curKey = key(cur.x, cur.y);
            if (closed.has(curKey)) continue;
            if (goalFn(cur.x, cur.y)) {
                const path = [];
                let k = curKey;
                while (k !== startKey) {
                    const [px, py] = k.split(',').map(Number);
                    path.push({ x: px, y: py });
                    k = cameFrom.get(k);
                    if (k == null) return null;
                }
                path.reverse();
                return path;
            }
            closed.add(curKey);
            for (const [dx, dy, cost] of directions) {
                const nx = cur.x + dx;
                const ny = cur.y + dy;
                if (!this._rttNodeValid(unit, nx, ny)) continue;
                if (dx !== 0 && dy !== 0) {
                    if (!this._rttNodeValid(unit, cur.x + dx, cur.y) ||
                        !this._rttNodeValid(unit, cur.x, cur.y + dy)) continue;
                }
                if (options.avoidUnits && !this._rttCanStandAt(unit, nx, ny)) continue;
                if (options.avoidUnits && dx !== 0 && dy !== 0 &&
                    (!this._rttCanStandAt(unit, cur.x + dx, cur.y) ||
                     !this._rttCanStandAt(unit, cur.x, cur.y + dy))) continue;
                const nk = key(nx, ny);
                if (closed.has(nk)) continue;
                const ng = cur.g + cost;
                const prev = gScore.get(nk);
                if (prev !== undefined && ng >= prev - 1e-9) continue;
                gScore.set(nk, ng);
                cameFrom.set(nk, curKey);
                this._rttHeapPush(open, {
                    x: nx, y: ny, g: ng, f: ng + heuristic(nx, ny)
                });
            }
        }
        return null;
    },

    _rttFindPathToRange(unit, target, avoidUnits = false, rangeOverride = null) {
        const range = rangeOverride != null ? rangeOverride : this._rttRangeOf(unit);
        if (this._rttUnitDistance(unit, target) <= range) return [];
        const targetPoints = this._rttTargetPoints(target);
        let hx = 0, hy = 0;
        targetPoints.forEach(p => { hx += p.x; hy += p.y; });
        hx /= targetPoints.length;
        hy /= targetPoints.length;
        return this._rttFindPath(unit, null, null, {
            goalFn: (x, y) => this._rttNodeDistanceToUnit(x, y, unit, target) <= range,
            heuristicX: hx,
            heuristicY: hy,
            avoidUnits
        });
    }
});
