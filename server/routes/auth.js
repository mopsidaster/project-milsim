const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { JWT_SECRET } = require('../auth');

module.exports = function createAuthRoutes({ db, auth, upload }) {
    const router = express.Router();

    router.post('/api/register', async (req, res) => {
        const { nickname, password } = req.body;
        if (!nickname || !password) return res.status(400).json({ error: 'Введите ник и пароль' });
        try {
            const hash = await bcrypt.hash(password, 10);
            const stmt = db.prepare('INSERT INTO users (nickname, password) VALUES (?, ?)');
            const info = stmt.run(nickname, hash);
            const token = jwt.sign({ id: info.lastInsertRowid, nickname }, JWT_SECRET);
            res.json({ token, user: { id: info.lastInsertRowid, nickname, bio: '', avatar: 'default.png', favorite_faction: 'LAZAR' } });
        } catch (e) {
            if (e.message.includes('UNIQUE')) res.status(400).json({ error: 'Ник уже занят' });
            else res.status(500).json({ error: 'Ошибка сервера' });
        }
    });

    router.post('/api/login', async (req, res) => {
        const { nickname, password } = req.body;
        const user = db.prepare('SELECT * FROM users WHERE nickname = ?').get(nickname);
        if (!user) return res.status(400).json({ error: 'Неверный ник или пароль' });
        const valid = await bcrypt.compare(password, user.password);
        if (!valid) return res.status(400).json({ error: 'Неверный ник или пароль' });
        const token = jwt.sign({ id: user.id, nickname: user.nickname }, JWT_SECRET);
        res.json({ token, user });
    });

    // ИСПРАВЛЕНО: Возвращаем обновленного пользователя
    router.put('/api/profile', auth, upload.single('avatar'), (req, res) => {
        const { bio, favoriteFaction } = req.body;
        let avatarPath = null;
        if (req.file) avatarPath = req.file.filename;

        if (avatarPath) {
            db.prepare('UPDATE users SET bio = ?, favorite_faction = ?, avatar = ? WHERE id = ?')
              .run(bio, favoriteFaction, avatarPath, req.userId);
        } else {
            db.prepare('UPDATE users SET bio = ?, favorite_faction = ? WHERE id = ?')
              .run(bio, favoriteFaction, req.userId);
        }

        const user = db.prepare('SELECT id, nickname, bio, avatar, favorite_faction FROM users WHERE id = ?').get(req.userId);
        res.json(user);
    });

    return router;
};
