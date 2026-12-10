const Assets = {
    images: {},
    sounds: {},
    musicTracks: [],

    musicVolume: parseFloat(localStorage.getItem('milsim_musicVol')) || 0.5,
    sfxVolume: parseFloat(localStorage.getItem('milsim_sfxVol')) || 0.8,

    currentMenuMusic: null,
    currentAmbientMusic: null,

    async load(list) {
        const promises = Object.entries(list).map(([key, src]) => {
            return new Promise((resolve, reject) => {
                if (src.endsWith('.png') || src.endsWith('.jpg')) {
                    const img = new Image();
                    img.onload  = () => { this.images[key] = img; resolve(); };
                    img.onerror = () => reject(new Error(`Не загрузилось: ${src}`));
                    img.src = src;
                } else {
                    const audio = new Audio();
                    audio.addEventListener('canplaythrough', () => { this.sounds[key] = audio; resolve(); }, { once: true });
                    audio.addEventListener('error', () => reject(new Error(`Ошибка аудио: ${src}`)), { once: true });
                    audio.src = src;
                    audio.load();
                }
            });
        });

        await Promise.all(promises);

        try {
            const res = await fetch('assets/music/manifest.json');
            if (res.ok) {
                const trackFiles = await res.json();
                this.musicTracks = trackFiles;

                const musicPromises = trackFiles.map((file, index) => {
                    return new Promise((resolve) => {
                        const audio = new Audio();
                        const key = `MUSIC_${index}`;
                        audio.addEventListener('canplaythrough', () => { this.sounds[key] = audio; resolve(); }, { once: true });
                        audio.addEventListener('error', () => { resolve(); }, { once: true });
                        audio.src = `assets/music/${file}`;
                        audio.load();
                    });
                });
                await Promise.all(musicPromises);
            }
        } catch (e) {
            console.warn('Не удалось загрузить музыку:', e);
        }
    },

    getImage(key) { return this.images[key]; },

    playSound(key, volumeMultiplier = 1.0, loop = false) {
        const original = this.sounds[key];
        if (!original) return null;
        const snd = original.cloneNode();
        snd.volume = Math.min(1, this.sfxVolume * volumeMultiplier);
        snd.loop = loop;
        snd.play().catch(e => console.warn('Ошибка воспроизведения:', e));
        return snd;
    },

    playMusic(key, loop = true) {
        const original = this.sounds[key];
        if (!original) return null;

        this.stopMusic();

        const snd = original.cloneNode();
        snd.volume = this.musicVolume;
        snd.loop = loop;

        // Защита от остановки браузером (когда вкладка теряет фокус)
        snd.addEventListener('pause', () => {
            // Если трек поставился на паузу не нами (мы не останавливали), а вкладка активна
            if (document.visibilityState === 'visible' && !snd.manuallyStopped) {
                setTimeout(() => snd.play().catch(() => {}), 100);
            }
        });

        snd.play().catch(e => console.warn('Ошибка воспроизведения музыки:', e));
        return snd;
    },

    playRandomMenuMusic() {
        if (this.musicTracks.length === 0) return null;
        const randomIndex = Math.floor(Math.random() * this.musicTracks.length);
        const key = `MUSIC_${randomIndex}`;
        return this.playMusic(key, true);
    },

    stopMusic() {
        if (this.currentMenuMusic) {
            this.currentMenuMusic.manuallyStopped = true;
            this.currentMenuMusic.pause();
            this.currentMenuMusic = null;
        }
        if (this.currentAmbientMusic) {
            this.currentAmbientMusic.manuallyStopped = true;
            this.currentAmbientMusic.pause();
            this.currentAmbientMusic = null;
        }
    },

    stopSound(sndInstance) {
        if (sndInstance) {
            sndInstance.pause();
            sndInstance.currentTime = 0;
        }
    },

    setMusicVolume(val) {
        this.musicVolume = val;
        localStorage.setItem('milsim_musicVol', val);
        if (this.currentMenuMusic) this.currentMenuMusic.volume = val;
        if (this.currentAmbientMusic) this.currentAmbientMusic.volume = val;
    },

    setSfxVolume(val) {
        this.sfxVolume = val;
        localStorage.setItem('milsim_sfxVol', val);
    }
};