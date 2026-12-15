const express = require('express');

module.exports = function createMapRoutes({ db, auth }) {
    const router = express.Router();

    router.post('/api/maps/upload', auth, (req, res) => {
        const { name, description, data } = req.body;
        const stmt = db.prepare('INSERT INTO community_maps (author_id, name, description, data) VALUES (?, ?, ?, ?)');
        const info = stmt.run(req.userId, name, description, JSON.stringify(data));
        res.json({ id: info.lastInsertRowid, message: 'Карта загружена' });
    });

    router.get('/api/maps', auth, (req, res) => {
        const maps = db.prepare(`
            SELECT m.id, m.name, m.description, m.created_at, m.data, u.nickname as author,
                   (SELECT AVG(rating) FROM map_reviews WHERE map_id = m.id) as avg_rating
            FROM community_maps m
            JOIN users u ON m.author_id = u.id
        `).all();
        res.json(maps.map(row => {
            let parsed = {};
            try { parsed = JSON.parse(row.data || '{}'); } catch (e) { parsed = {}; }
            const width = Number(parsed.width) || 0;
            const height = Number(parsed.height) || 0;
            const mode = parsed.mode || 'DM';
            let teamSize = parsed.teamSize || (width >= 64 ? 'medium' : 'small');
            if (width >= 64 && teamSize === 'small') teamSize = 'medium';
            return {
                id: row.id,
                name: row.name,
                description: row.description,
                created_at: row.created_at,
                author: row.author,
                avg_rating: row.avg_rating,
                mode,
                width,
                height,
                teamSize
            };
        }));
    });

    router.get('/api/maps/:id', auth, (req, res) => {
        const map = db.prepare('SELECT * FROM community_maps WHERE id = ?').get(req.params.id);
        if (!map) return res.status(404).json({ error: 'Карта не найдена' });
        map.data = JSON.parse(map.data);
        res.json(map);
    });

    router.post('/api/maps/:id/review', auth, (req, res) => {
        const existing = db.prepare('SELECT id FROM map_reviews WHERE map_id = ? AND user_id = ?').get(req.params.id, req.userId);
        if (existing) return res.status(400).json({ error: 'Вы уже оставляли отзыв на эту карту' });
        const { rating, comment } = req.body;
        try {
            db.prepare('INSERT INTO map_reviews (map_id, user_id, rating, comment) VALUES (?, ?, ?, ?)')
              .run(req.params.id, req.userId, rating, comment);
            res.json({ message: 'Отзыв добавлен' });
        } catch (e) {
            if (e.code && String(e.code).startsWith('SQLITE_CONSTRAINT')) {
                return res.status(400).json({ error: 'Вы уже оставляли отзыв на эту карту' });
            }
            res.status(500).json({ error: 'Ошибка сервера' });
        }
    });

    router.get('/api/maps/:id/reviews', auth, (req, res) => {
        const reviews = db.prepare(`
            SELECT r.rating, r.comment, r.created_at, u.nickname
            FROM map_reviews r
            JOIN users u ON r.user_id = u.id
            WHERE r.map_id = ?
            ORDER BY r.created_at DESC
        `).all(req.params.id);
        res.json(reviews);
    });

    return router;
};
