const CONFIG = {
    TILE_SIZE: 24,
    GRID_COLOR: 'rgba(0, 0, 0, 0.25)',
    HOVER_COLOR: 'rgba(255, 255, 255, 0.9)',
    FOG_COLOR: 'rgba(0, 0, 0, 0.85)',
    MOVE_POINTS: 3,
    SHOTS_PER_TURN: 1,
    BINOCULAR_USES: 3,
    MIN_ZOOM: 0.5,
    MAX_ZOOM: 2.0,
    ZOOM_STEP: 0.2,

    RTT: {
        INFANTRY_SPEED: 4.2,      // клеток в секунду
        BTR_SPEED: 2.8,
        BM_SPEED: 3.4,
        AI_SPEED_MULT: 0.65,
        ROAD_SPEED_MULT: 1.25,
        FOREST_SPEED_MULT: 0.8,
        TRENCH_SPEED_MULT: 0.85,
        SIGHT_BONUS: 2,
        AI_FIRE_COOLDOWN_MULT: 1.5,
        AI_MISS_CHANCE: 0.15,
        FIRE_COOLDOWNS: {
            AK74: 0.9,
            MOSIN: 1.6,
            MP5: 0.75,
            RPG7: 2.8,
            BTR: 1.4,
            BM: 1.2
        }
    },

    // Режим «Захват точки»
    CAPTURE: {
        BASE_TIME: 180,          // сек. на захват 1 солдатом на карте 32×32
        WIN_HOLD_TIME: 60,       // сек. удержания всех точек с преимуществом
        ZONE_RADIUS: 2,          // радиус зоны точки по умолчанию
        MAX_POINTS_32: 1,        // для карты 32×32 — только одна точка
        RESPAWN_DELAY: 8,        // сек. до возрождения
        MIN_TIME: 10             // минимальное время захвата, сек.
    },

    MAP_SIZES: [
        { w: 32, h: 32, label: '32×32', enabled: true },
        { w: 64, h: 64, label: '64×64', enabled: true, minSoldiers: 8 },
        { w: 128, h: 128, label: '128×128', enabled: false },
        { w: 256, h: 256, label: '256×256', enabled: false },
    ],

    GAME_MODES: [
        { id: 'DM', label: 'Deathmatch', enabled: true },
        { id: 'FRONT', label: 'Линия фронта', enabled: false },
        { id: 'CAPTURE', label: 'Захват точек', enabled: true },
    ],

    TEAM_SIZES: [
        { id: 'small', soldiers: 5, btr: 0, bm: 1, label: '5 солдат + 1 бронемашина', enabled: true,
          roles: { COMMANDER: 1, SCOUT: 1, ASSAULT: 2, MEDIC: 1 },
          weapons: { RPG7: 1, MOSIN: 2 }, soldierRespawns: 3, vehicleRespawns: 1 },
        { id: 'medium', soldiers: 8, btr: 1, bm: 1, label: '8 солдат + 1 БТР + 1 бронемашина', enabled: true,
          roles: { COMMANDER: 1, SCOUT: 2, ASSAULT: 2, MEDIC: 2, BUILDER: 1 },
          weapons: { RPG7: 2, MOSIN: 3 }, soldierRespawns: 2, vehicleRespawns: 2 },
        { id: 'large', soldiers: 10, btr: 2, bm: 2, label: '10 солдат + 2 БТР + 2 бронемашины', enabled: true,
          roles: { COMMANDER: 1, SCOUT: 2, ASSAULT: 4, MEDIC: 2, BUILDER: 1 },
          weapons: { RPG7: 2, MOSIN: 4 }, soldierRespawns: 2, vehicleRespawns: 1 },
        { id: 'squad', soldiers: 12, btr: 2, bm: 2, label: '12 солдат + 2 БТР + 2 бронемашины', enabled: true,
          roles: { COMMANDER: 1, SCOUT: 2, ASSAULT: 5, MEDIC: 2, BUILDER: 2 },
          weapons: { RPG7: 2, MOSIN: 5 }, soldierRespawns: 2, vehicleRespawns: 1 },
    ],

    DEFAULT_MAP_SIZE: 32,
    DEFAULT_MODE: 'DM',
    DEFAULT_TEAM_SIZE: 'small',
};

const TILE_TYPES = {
    GRASS:  { color: '#5aa046', sprite: 'GRASS',  passable: true,  evasion: 0,    label: 'Трава' },
    FOREST: { color: '#1e6428', sprite: 'FOREST', passable: true,  evasion: 0.10, label: 'Лес'   },
    HOUSE:  { color: '#966446', sprite: 'HOUSE',  passable: true,  evasion: 0.25, label: 'Дом'   },
    WATER:  { color: '#3c78c8', sprite: 'WATER',  passable: false, evasion: 0,    label: 'Вода'  },
    TRENCH: { color: '#5a4630', sprite: 'TRENCH_0', passable: true, evasion: 0,   label: 'Окоп'  },

    // Новые виды дорог (свойства одинаковые)
    ROAD1:   { color: '#888888', sprite: 'ROAD1',   passable: true, evasion: 0, label: 'Дорога (гор.)' },
    ROAD2:   { color: '#888888', sprite: 'ROAD2',   passable: true, evasion: 0, label: 'Дорога (верт.)' },
    ROAD_R1: { color: '#888888', sprite: 'ROAD_R1', passable: true, evasion: 0, label: 'Поворот (верх)' },
    ROAD_R2: { color: '#888888', sprite: 'ROAD_R2', passable: true, evasion: 0, label: 'Поворот (низ)' },
    ROAD_R3: { color: '#888888', sprite: 'ROAD_R3', passable: true, evasion: 0, label: 'Поворот (лево-верх)' },
    ROAD_R4: { color: '#888888', sprite: 'ROAD_R4', passable: true, evasion: 0, label: 'Поворот (лево-низ)' },
    ROAD_C:  { color: '#888888', sprite: 'ROAD_C',  passable: true, evasion: 0, label: 'Перекресток' },
    ROAD:    { color: '#888888', sprite: 'ROAD_0',  passable: true, evasion: 0, label: 'Дорога' },
};
const DEFAULT_TILE = 'GRASS';

const TEAMS = {
    LAZAR:  { name: 'Lazar',  sprite: 'LAZAR', btrSprite: 'BTR_LAZAR', bmSprite: 'BM_LAZAR' },
    CERBER: { name: 'Cerber', sprite: 'CERBER', btrSprite: 'BTR_CERBER', bmSprite: 'BM_CERBER' }
};

const CLASSES = {
    COMMANDER: {
        name: 'Командир',
        hpMod: 5, armorMod: 5, visMod: 0,
        label: 'Командир',
        isCommander: true
    },
    ASSAULT: { name: 'Штурмовик', hpMod: 5,  armorMod: 0,  visMod: 0, label: 'Штурмовик' },
    MEDIC:   { name: 'Медик',     hpMod: -2, armorMod: 0,  visMod: 0, label: 'Медик' },
    SCOUT:   { name: 'Разведчик', hpMod: -5, armorMod: 5,  visMod: 1, label: 'Разведчик' },
    BUILDER: { name: 'Строитель', hpMod: 0,  armorMod: 0,  visMod: 0, label: 'Строитель' }
};

const WEAPONS = {
    AK74:  { name: 'АК-74', hpDmg: 2, armorDmg: 4, range: 4, shots: 2, sound: 'SOUND_AK74' },
    MOSIN: { name: 'Винтовка Мосина', hpDmg: 3, armorDmg: 6, range: 8, shots: 1, sound: 'SOUND_MOSIN' },
    MP5:   { name: 'МП5', hpDmg: 4, armorDmg: 2, range: 3, shots: 2, sound: 'SOUND_MP5' },
    RPG7:  { name: 'РПГ-7', hpDmg: 25, armorDmg: 15, range: 5, shots: 1, sound: 'SOUND_RPG', isRPG: true, blastRadius: 1 }
};

const BTR_STATS = {
    maxHp: 30, maxArmor: 30, visibility: 3,
    weaponName: 'Пулемет БТР', hpDmg: 5, armorDmg: 99, range: 4, sound: 'SOUND_BTR'
};

const BM_STATS = {
    maxHp: 10, maxArmor: 15, visibility: 3, capacity: 6,
    weaponName: 'Легкий пулемет', hpDmg: 4, armorDmg: 6, range: 4, sound: 'SOUND_BTR'
};

const VEHICLE_TYPES = { BTR: BTR_STATS, BM: BM_STATS };

const BASE_STATS = { hp: 10, armor: 10, visibility: 2 };
const MORALE_BONUS = { hp: 2, armor: 2 };
const TRENCH_BONUS = { hp: 2, armor: 2, missChance: 0.4 };
const TOWER_STATS = { maxHp: 10, maxArmor: 5, visibility: 10 };

// ГЛОБАЛЬНЫЕ КОНСТАНТЫ
const SCREEN_WIDTH = CONFIG.MAP_SIZES[0].w * CONFIG.TILE_SIZE;
const SCREEN_HEIGHT = CONFIG.MAP_SIZES[0].h * CONFIG.TILE_SIZE;
