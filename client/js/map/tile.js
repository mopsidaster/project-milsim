class Tile {
    constructor(x, y, type = DEFAULT_TILE) {
        this.x = x;
        this.y = y;
        this.type = type;
        this.variant = null;
    }
    get color() { return TILE_TYPES[this.type].color; }
    get passable() { return TILE_TYPES[this.type].passable; }
    get evasion() { return TILE_TYPES[this.type].evasion; }
}
