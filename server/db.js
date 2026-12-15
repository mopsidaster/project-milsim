const Database = require('better-sqlite3');

const db = new Database('milsim.db');

// --- Инициализация БД ---
db.exec(`
    CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        nickname TEXT UNIQUE,
        password TEXT,
        bio TEXT DEFAULT '',
        avatar TEXT DEFAULT 'default.png',
        favorite_faction TEXT DEFAULT 'LAZAR',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS friendships (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER,
        friend_id INTEGER,
        status TEXT DEFAULT 'pending',
        FOREIGN KEY(user_id) REFERENCES users(id),
        FOREIGN KEY(friend_id) REFERENCES users(id)
    );
    CREATE TABLE IF NOT EXISTS community_maps (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        author_id INTEGER,
        name TEXT,
        data TEXT,
        description TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY(author_id) REFERENCES users(id)
    );
    CREATE TABLE IF NOT EXISTS map_reviews (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        map_id INTEGER,
        user_id INTEGER,
        rating INTEGER,
        comment TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY(map_id) REFERENCES community_maps(id),
        FOREIGN KEY(user_id) REFERENCES users(id)
    );
    CREATE TABLE IF NOT EXISTS chat_messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER,
        nickname TEXT,
        message TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS direct_messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        sender_id INTEGER,
        receiver_id INTEGER,
        message TEXT,
        is_read INTEGER DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY(sender_id) REFERENCES users(id),
        FOREIGN KEY(receiver_id) REFERENCES users(id)
    );
    CREATE INDEX IF NOT EXISTS idx_direct_messages_pair ON direct_messages(sender_id, receiver_id, created_at);

    DELETE FROM map_reviews
    WHERE id NOT IN (SELECT MAX(id) FROM map_reviews GROUP BY map_id, user_id);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_map_reviews_map_user ON map_reviews(map_id, user_id);
`);

module.exports = { db };
