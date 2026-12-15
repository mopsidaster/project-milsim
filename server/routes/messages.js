const express = require('express');

module.exports = function createMessageRoutes({ db, auth, sendToUser }) {
    const router = express.Router();

    // --- Личные сообщения ---
    router.get('/api/messages/conversations', auth, (req, res) => {
        const conversations = db.prepare(`
            SELECT u.id, u.nickname, u.avatar, dm.id AS message_id,
                   dm.message AS last_message, dm.created_at AS last_message_at,
                   dm.sender_id AS last_sender_id,
                   (SELECT COUNT(*) FROM direct_messages unread
                    WHERE unread.sender_id = u.id AND unread.receiver_id = ? AND unread.is_read = 0) AS unread
            FROM direct_messages dm
            JOIN users u ON u.id = CASE WHEN dm.sender_id = ? THEN dm.receiver_id ELSE dm.sender_id END
            WHERE dm.id IN (
                SELECT MAX(id) FROM direct_messages
                WHERE sender_id = ? OR receiver_id = ?
                GROUP BY CASE WHEN sender_id = ? THEN receiver_id ELSE sender_id END
            )
            ORDER BY dm.id DESC
        `).all(req.userId, req.userId, req.userId, req.userId, req.userId);
        res.json(conversations);
    });

    router.post('/api/messages/:userId/read', auth, (req, res) => {
        const info = db.prepare(`
            UPDATE direct_messages SET is_read = 1
            WHERE sender_id = ? AND receiver_id = ? AND is_read = 0
        `).run(req.params.userId, req.userId);
        res.json({ message: 'Сообщения прочитаны', changed: info.changes });
    });

    router.get('/api/messages/:userId', auth, (req, res) => {
        const peer = db.prepare('SELECT id FROM users WHERE id = ?').get(req.params.userId);
        if (!peer) return res.status(404).json({ error: 'Пользователь не найден' });
        const messages = db.prepare(`
            SELECT dm.id, dm.sender_id, dm.receiver_id, dm.message, dm.is_read, dm.created_at,
                   u.nickname AS sender_nickname, u.avatar AS sender_avatar
            FROM direct_messages dm
            JOIN users u ON u.id = dm.sender_id
            WHERE (dm.sender_id = ? AND dm.receiver_id = ?) OR (dm.sender_id = ? AND dm.receiver_id = ?)
            ORDER BY dm.id ASC
        `).all(req.userId, req.params.userId, req.params.userId, req.userId);
        res.json(messages);
    });

    router.post('/api/messages/:userId', auth, (req, res) => {
        const peerId = Number(req.params.userId);
        const text = typeof req.body.message === 'string' ? req.body.message.trim() : '';
        if (!text) return res.status(400).json({ error: 'Сообщение не может быть пустым' });
        if (peerId === req.userId) return res.status(400).json({ error: 'Нельзя отправить сообщение самому себе' });
        const peer = db.prepare('SELECT id FROM users WHERE id = ?').get(peerId);
        if (!peer) return res.status(404).json({ error: 'Пользователь не найден' });

        const info = db.prepare('INSERT INTO direct_messages (sender_id, receiver_id, message) VALUES (?, ?, ?)')
          .run(req.userId, peerId, text);
        const sender = db.prepare('SELECT nickname, avatar FROM users WHERE id = ?').get(req.userId);
        const dm = {
            id: info.lastInsertRowid,
            sender_id: req.userId,
            receiver_id: peerId,
            message: text,
            is_read: 0,
            created_at: new Date().toISOString(),
            sender_nickname: sender ? sender.nickname : '',
            sender_avatar: sender ? sender.avatar : 'default.png'
        };

        sendToUser(peerId, { type: 'dm', message: dm });

        res.json({ dm });
    });

    return router;
};
