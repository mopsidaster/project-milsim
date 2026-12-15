const express = require('express');

module.exports = function createUserRoutes({ db, auth, isUserOnline }) {
    const router = express.Router();

    router.get('/api/users/search', auth, (req, res) => {
        const { q } = req.query;
        const users = db.prepare('SELECT id, nickname, avatar, favorite_faction FROM users WHERE nickname LIKE ?').all(`%${q}%`);
        res.json(users.map(u => ({ ...u, online: isUserOnline(u.id) })));
    });

    router.get('/api/users/:id', auth, (req, res) => {
        const user = db.prepare('SELECT id, nickname, bio, avatar, favorite_faction FROM users WHERE id = ?').get(req.params.id);
        if (!user) return res.status(404).json({ error: 'Пользователь не найден' });
        res.json({ ...user, online: isUserOnline(user.id) });
    });

    router.post('/api/friends/add', auth, (req, res) => {
        const { friendId } = req.body;
        if (!friendId) return res.status(400).json({ error: 'Не указан пользователь' });
        if (Number(friendId) === req.userId) return res.status(400).json({ error: 'Нельзя добавить себя' });
        const target = db.prepare('SELECT id FROM users WHERE id = ?').get(friendId);
        if (!target) return res.status(404).json({ error: 'Пользователь не найден' });
        try {
            const existing = db.prepare(`
                SELECT id, status FROM friendships
                WHERE (user_id = ? AND friend_id = ?) OR (user_id = ? AND friend_id = ?)
            `).get(req.userId, friendId, friendId, req.userId);
            if (existing) {
                if (existing.status === 'accepted') return res.status(400).json({ error: 'Вы уже друзья' });
                return res.status(400).json({ error: 'Заявка уже отправлена или ожидает ответа' });
            }
            db.prepare('INSERT INTO friendships (user_id, friend_id) VALUES (?, ?)').run(req.userId, friendId);
            res.json({ message: 'Заявка отправлена' });
        } catch (e) {
            res.status(400).json({ error: 'Не удалось отправить заявку' });
        }
    });

    router.post('/api/friends/accept', auth, (req, res) => {
        const { friendId } = req.body;
        const info = db.prepare(`
            UPDATE friendships SET status = 'accepted'
            WHERE user_id = ? AND friend_id = ? AND status = 'pending'
        `).run(friendId, req.userId);
        if (info.changes === 0) return res.status(404).json({ error: 'Заявка не найдена' });
        res.json({ message: 'Заявка принята' });
    });

    router.post('/api/friends/reject', auth, (req, res) => {
        const { friendId } = req.body;
        const info = db.prepare(`
            DELETE FROM friendships
            WHERE user_id = ? AND friend_id = ? AND status = 'pending'
        `).run(friendId, req.userId);
        if (info.changes === 0) return res.status(404).json({ error: 'Заявка не найдена' });
        res.json({ message: 'Заявка отклонена' });
    });

    router.get('/api/friends', auth, (req, res) => {
        const friends = db.prepare(`
            SELECT u.id, u.nickname, u.avatar, f.status,
                   CASE WHEN f.user_id = ? THEN 'outgoing' ELSE 'incoming' END AS direction
            FROM friendships f
            JOIN users u ON u.id = CASE WHEN f.user_id = ? THEN f.friend_id ELSE f.user_id END
            WHERE f.user_id = ? OR f.friend_id = ?
            ORDER BY f.id DESC
        `).all(req.userId, req.userId, req.userId, req.userId);
        res.json(friends.map(f => ({ ...f, online: isUserOnline(f.id) })));
    });

    return router;
};
