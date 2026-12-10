const CONFIG = {
    TILE_SIZE: 24,
    MAP_WIDTH: 32,
    MAP_HEIGHT: 32,
    GRID_COLOR: 'rgba(0, 0, 0, 0.25)',
    HOVER_COLOR: 'rgba(255, 255, 255, 0.9)',
    FOG_COLOR: 'rgba(0, 0, 0, 0.85)',
    MOVE_POINTS: 3,
    SHOTS_PER_TURN: 1,
    BINOCULAR_USES: 3,
    MIN_ZOOM: 0.5,
    MAX_ZOOM: 2.0,
    ZOOM_STEP: 0.2
};

const TILE_TYPES = {
    GRASS:  { color: '#5aa046', sprite: 'GRASS',  passable: true,  evasion: 0,    label: 'Трава' },
    FOREST: { color: '#1e6428', sprite: 'FOREST', passable: true,  evasion: 0.10, label: 'Лес'   },
    HOUSE:  { color: '#966446', sprite: 'HOUSE',  passable: true,  evasion: 0.25, label: 'Дом'   },
    WATER:  { color: '#3c78c8', sprite: 'WATER',  passable: false, evasion: 0,    label: 'Вода'  },
    ROAD:   { color: '#888888', sprite: 'ROAD',   passable: true,  evasion: 0,    label: 'Дорога' } // НОВОЕ
};
const DEFAULT_TILE = 'GRASS';

const TEAMS = {
    LAZAR:  { name: 'Lazar',  sprite: 'LAZAR' },
    CERBER: { name: 'Cerber', sprite: 'CERBER' }
};

const CLASSES = {
    ASSAULT: { name: 'Штурмовик', hpMod: 5,  armorMod: 0,  visMod: 0, label: 'Штурмовик' },
    MEDIC:   { name: 'Медик',     hpMod: -2, armorMod: 0,  visMod: 0, label: 'Медик' },
    SCOUT:   { name: 'Разведчик', hpMod: -5, armorMod: 5,  visMod: 1, label: 'Разведчик' }
};

const WEAPONS = {
    AK74:  { name: 'АК-74', hpDmg: 2, armorDmg: 4, range: 4, shots: 2, sound: 'SOUND_AK74', desc: 'Урон: 2 HP / 4 Броня.' },
    MOSIN: { name: 'Винтовка Мосина', hpDmg: 3, armorDmg: 6, range: 8, shots: 1, sound: 'SOUND_MOSIN', desc: 'Урон: 3 HP / 6 Броня.' },
    MP5:   { name: 'МП5', hpDmg: 4, armorDmg: 2, range: 3, shots: 2, sound: 'SOUND_MP5', desc: 'Урон: 4 HP / 2 Броня.' },
    RPG7:  { name: 'РПГ-7', hpDmg: 25, armorDmg: 15, range: 5, shots: 1, sound: 'SOUND_AK74', desc: 'Урон: 15 Броня / 25 HP (по области).' } // НОВОЕ
};

const BTR_STATS = {
    maxHp: 30,
    maxArmor: 30,
    visibility: 3,
    weaponName: 'Пулемет БТР',
    hpDmg: 5,
    armorDmg: 99,
    range: 4,
    sound: 'SOUND_AK74'
};

const BASE_STATS = { hp: 10, armor: 10, visibility: 2 };
const SCREEN_WIDTH  = CONFIG.MAP_WIDTH  * CONFIG.TILE_SIZE;
const SCREEN_HEIGHT = CONFIG.MAP_HEIGHT * CONFIG.TILE_SIZE;