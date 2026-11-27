const { DatabaseSync } = require("node:sqlite");
const path = require("path");

const db = new DatabaseSync(
    path.join(__dirname, "afiya.db")
);

// إنشاء جدول الحسابات
db.exec(`
    CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        fullName TEXT NOT NULL,
        phone TEXT NOT NULL UNIQUE,
        accountType TEXT NOT NULL,
        password TEXT,
        status TEXT NOT NULL,
        createdAt TEXT DEFAULT CURRENT_TIMESTAMP
    );
`);

// إنشاء جدول الوثائق المهنية
db.exec(`
    CREATE TABLE IF NOT EXISTS professional_documents (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        userId INTEGER NOT NULL,
        fileName TEXT NOT NULL,
        filePath TEXT NOT NULL,
        uploadedAt TEXT DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (userId) REFERENCES users(id)
    );
`);

// إنشاء جدول البيانات المهنية
db.exec(`
    CREATE TABLE IF NOT EXISTS professional_profiles (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        userId INTEGER NOT NULL UNIQUE,
        specialty TEXT,
        qualification TEXT,
        experience INTEGER,
        services TEXT,
        availability TEXT,
        labName TEXT,
        license TEXT,
        FOREIGN KEY (userId) REFERENCES users(id)
    );
`);

// التأكد من وجود الأعمدة الإضافية
const userColumns = db.prepare(
    "PRAGMA table_info(users)"
).all();

const columnNames = userColumns.map(column => column.name);

if (!columnNames.includes("gender")) {
    db.exec("ALTER TABLE users ADD COLUMN gender TEXT");
}

if (!columnNames.includes("address")) {
    db.exec("ALTER TABLE users ADD COLUMN address TEXT");
}

// إنشاء جدول جلسات تسجيل الدخول
db.exec(`
    CREATE TABLE IF NOT EXISTS user_sessions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        userId INTEGER NOT NULL,
        sessionToken TEXT NOT NULL UNIQUE,
        expiresAt TEXT NOT NULL,
        createdAt TEXT DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (userId) REFERENCES users(id)
    );
`);

module.exports = db;