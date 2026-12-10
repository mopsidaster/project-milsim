window.addEventListener('load', async () => {
    try {
        await Assets.load({
            // Картинки
            GRASS:  'assets/tiles/grass.png',
            FOREST: 'assets/tiles/forest.png',
            HOUSE:  'assets/tiles/house.png',
            WATER:  'assets/tiles/water.png',
            ROAD:   'assets/tiles/road.png',
            LAZAR:  'assets/soldiers/lazar.png',
            CERBER: 'assets/soldiers/cerber.png',
            BTR_LAZAR: 'assets/soldiers/btr-l.png',
            BTR_CERBER: 'assets/soldiers/btr-c.png',

            // Звуки выстрелов
            SOUND_AK74:  'assets/sounds/ak74.mp3',
            SOUND_MOSIN: 'assets/sounds/mosin.mp3',
            SOUND_MP5:   'assets/sounds/mp5.mp3',
            SOUND_RPG:   'assets/sounds/rpg.mp3',
            BTR_STATS_SOUND: 'assets/sounds/btr.mp3',

            // Музыка из папки music
            SOUND_AMBIENT: 'assets/music/ambient.mp3',
            MUSIC_MENU_1:  'assets/music/menu1.mp3',
            MUSIC_MENU_2:  'assets/music/menu2.mp3'
        });

        const editor = new Editor(document.getElementById('editor-canvas'));
        UI.init(editor);

        // Запуск музыки меню (через первый клик)
        const startMusic = () => {
            Assets.currentMenuMusic = Assets.playMusic('MUSIC_MENU_1', true);
            document.removeEventListener('click', startMusic);
        };
        document.addEventListener('click', startMusic);

        UI.showScreen('menu');
    } catch (err) {
        console.error(err);
        document.body.innerHTML = `<pre style="color:red;padding:20px">${err.message}</pre>`;
    }
});