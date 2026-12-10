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
            SOUND_BTR:   'assets/sounds/btr.mp3'
        });

        const editor = new Editor(document.getElementById('editor-canvas'));
        UI.init(editor);

        // Разблокировка аудио
        const unlockAudio = () => {
            // Играем пустой звук для разблокировки
            const tempAudio = new Audio();
            tempAudio.play().catch(() => {});

            // Включаем меню музыку
            if (!Assets.isMusicPlaying && Assets.musicTracks.length > 0) {
                Assets.playRandomMenuMusic();
            }
            document.removeEventListener('click', unlockAudio);
        };
        document.addEventListener('click', unlockAudio);

        UI.showScreen('menu');
    } catch (err) {
        console.error(err);
        document.body.innerHTML = `<pre style="color:red;padding:20px">${err.message}</pre>`;
    }
});