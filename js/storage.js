const Storage = {
    KEY_INDEX: 'rts_map_index',
    KEY_MAP_PREFIX: 'rts_map_',

    listMapNames() {
        try {
            const raw = localStorage.getItem(this.KEY_INDEX);
            return raw ? JSON.parse(raw) : [];
        } catch { return []; }
    },

    saveMap(name, map) {
        const names = this.listMapNames();
        if (!names.includes(name)) {
            names.push(name);
            localStorage.setItem(this.KEY_INDEX, JSON.stringify(names));
        }
        localStorage.setItem(this.KEY_MAP_PREFIX + name, JSON.stringify(map.toJSON()));
    },

    loadMap(name) {
        const raw = localStorage.getItem(this.KEY_MAP_PREFIX + name);
        if (!raw) return null;
        try { return GameMap.fromJSON(JSON.parse(raw)); } catch (e) { return null; }
    },

    deleteMap(name) {
        const names = this.listMapNames().filter(n => n !== name);
        localStorage.setItem(this.KEY_INDEX, JSON.stringify(names));
        localStorage.removeItem(this.KEY_MAP_PREFIX + name);
    },

    hasMap(name) { return this.listMapNames().includes(name); }
};