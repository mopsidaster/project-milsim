window.addEventListener('load', async () => {
    try {
        await Assets.load({
            // Тайлы
            GRASS:  'assets/tiles/grass.png',
            FOREST: 'assets/tiles/forest.png',
            HOUSE:  'assets/tiles/house.png',
            WATER:  'assets/tiles/water.png',

            // Новые текстуры дорог
            ROAD1:   'assets/tiles/road1.png',
            ROAD2:   'assets/tiles/road2.png',
            ROAD_R1: 'assets/tiles/road-r1.png',
            ROAD_R2: 'assets/tiles/road-r2.png',
            ROAD_R3: 'assets/tiles/road-r3.png',
            ROAD_R4: 'assets/tiles/road-r4.png',
            ROAD_C:  'assets/tiles/road-c.png',

            // Новые текстуры юнитов
            LAZAR_S: 'assets/soldiers/lazar-s.png',
            CERBER_S: 'assets/soldiers/cerber-s.png',
            L_IN_FOREST: 'assets/soldiers/l-in-forest.png',
            C_IN_FOREST: 'assets/soldiers/c-in-forest.png',
            L_IN_HOUSE: 'assets/soldiers/l-in-house.png',
            C_IN_HOUSE: 'assets/soldiers/c-in-house.png',

            // Техника
            BTR_LAZAR: 'assets/soldiers/btr-l.png',
            BTR_CERBER: 'assets/soldiers/btr-c.png',

            // Звуки
            SOUND_AK74:  'assets/sounds/ak74.mp3',
            SOUND_MOSIN: 'assets/sounds/mosin.mp3',
            SOUND_MP5:   'assets/sounds/mp5.mp3',
            SOUND_RPG:   'assets/sounds/rpg.mp3',
            SOUND_BTR:   'assets/sounds/btr.mp3'
        });

        const menuScreen = document.getElementById('screen-menu');
        menuScreen.style.backgroundImage = 'url(assets/panelka.jpg)';
        menuScreen.style.backgroundSize = 'cover';
        menuScreen.style.backgroundPosition = 'center';

        const editor = new Editor(document.getElementById('editor-canvas'));
        UI.init(editor);
        UI.showScreen('menu');
    } catch (err) {
        console.error(err);
        document.body.innerHTML = `<pre style="color:red;padding:20px">${err.message}</pre>`;
    }
});