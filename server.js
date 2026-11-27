const express = require("express");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const multer = require("multer");

const db = require("./database");

const app = express();
const PORT = 3000;

// إعدادات الخادم
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// السماح بالاتصال من VS Code Live Server
app.use((req, res, next) => {
    const origin = req.headers.origin;

    if (origin && /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin)) {
        res.setHeader("Access-Control-Allow-Origin", origin);
        res.setHeader("Vary", "Origin");
    }

    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.setHeader(
        "Access-Control-Allow-Headers",
        "Content-Type, Authorization"
    );

    if (req.method === "OPTIONS") {
        return res.sendStatus(204);
    }

    next();
});

// إنشاء مجلد حفظ الوثائق
const uploadDirectory = path.join(__dirname, "uploads");

if (!fs.existsSync(uploadDirectory)) {
    fs.mkdirSync(uploadDirectory, { recursive: true });
}

// إعداد رفع الملفات
const storage = multer.diskStorage({
    destination: (req, file, callback) => {
        callback(null, uploadDirectory);
    },

    filename: (req, file, callback) => {
        const extension = path.extname(file.originalname).toLowerCase();
        callback(null, crypto.randomUUID() + extension);
    }
});

const upload = multer({
    storage: storage,
    limits: {
        fileSize: 5 * 1024 * 1024,
        files: 5
    },

    fileFilter: (req, file, callback) => {
        const allowedExtensions = [".pdf", ".jpg", ".jpeg", ".png"];
        const extension = path.extname(file.originalname).toLowerCase();

        const allowedTypes = [
            "application/pdf",
            "image/jpeg",
            "image/png"
        ];

        if (
            allowedExtensions.includes(extension) &&
            allowedTypes.includes(file.mimetype)
        ) {
            callback(null, true);
        } else {
            callback(new Error("نوع الملف غير مسموح."));
        }
    }
});

// إنشاء جلسة تسجيل دخول
function createSession(userId) {
    const sessionToken = crypto.randomBytes(32).toString("hex");

    const expiresAt = new Date(
        Date.now() + 7 * 24 * 60 * 60 * 1000
    ).toISOString();

    db.prepare(`
        INSERT INTO user_sessions (
            userId,
            sessionToken,
            expiresAt
        )
        VALUES (?, ?, ?)
    `).run(userId, sessionToken, expiresAt);

    return sessionToken;
}

// التحقق من جلسة المستخدم
function authenticateToken(req, res, next) {
    const authorization = req.headers.authorization || "";

    if (!authorization.startsWith("Bearer ")) {
        return res.status(401).json({
            success: false,
            message: "يرجى تسجيل الدخول أولاً."
        });
    }

    const token = authorization.slice(7).trim();

    if (!token) {
        return res.status(401).json({
            success: false,
            message: "رمز الجلسة غير صحيح."
        });
    }

    try {
        const session = db.prepare(`
            SELECT id, userId, expiresAt
            FROM user_sessions
            WHERE sessionToken = ?
        `).get(token);

        if (!session) {
            return res.status(401).json({
                success: false,
                message: "جلسة الدخول غير موجودة."
            });
        }

        if (Date.parse(session.expiresAt) <= Date.now()) {
            db.prepare(
                "DELETE FROM user_sessions WHERE id = ?"
            ).run(session.id);

            return res.status(401).json({
                success: false,
                message: "انتهت جلسة الدخول. يرجى تسجيل الدخول مجدداً."
            });
        }

        const user = db.prepare(`
            SELECT id, fullName, phone, accountType, status
            FROM users
            WHERE id = ?
        `).get(session.userId);

        if (!user) {
            return res.status(401).json({
                success: false,
                message: "الحساب غير موجود."
            });
        }

        req.user = user;
        req.sessionToken = token;

        next();

    } catch (error) {
        console.error("Authentication error:", error);

        return res.status(500).json({
            success: false,
            message: "حدث خطأ أثناء التحقق من جلسة الدخول."
        });
    }
}

// الصفحة الرئيسية
app.get("/", (req, res) => {
    res.send("عافية AFIYA - الخادم يعمل بنجاح 🌿");
});

// اختبار الخادم وقاعدة البيانات
app.get("/api/status", (req, res) => {
    res.json({
        success: true,
        message: "خادم عافية وقاعدة البيانات يعملان بنجاح"
    });
});

// استقبال طلبات إنشاء الحساب
app.post("/api/register", upload.array("documents", 5), async (req, res) => {
    try {
        const body = req.body;
        const files = req.files || [];

        const {
            accountType,
            fullName,
            phone,
            gender,
            address,
            password,
            confirmPassword,
            specialty,
            qualification,
            experience,
            services,
            availability,
            labName,
            license
        } = body;

        const allowedAccounts = ["patient", "nurse", "doctor", "lab"];

        if (!allowedAccounts.includes(accountType)) {
            return res.status(400).json({
                success: false,
                message: "نوع الحساب غير صحيح."
            });
        }

        if (!fullName || fullName.trim().length < 3) {
            return res.status(400).json({
                success: false,
                message: "يرجى إدخال الاسم الكامل."
            });
        }

        if (!/^07\d{9}$/.test(phone || "")) {
            return res.status(400).json({
                success: false,
                message: "رقم الهاتف غير صحيح."
            });
        }

        const isProfessional = accountType !== "patient";

        if (isProfessional) {
            if (
                !address ||
                (accountType !== "lab" && (!gender || !qualification)) ||
                !services ||
                !availability
            ) {
                return res.status(400).json({
                    success: false,
                    message: "يرجى إكمال جميع البيانات المهنية."
                });
            }

            if (
                (accountType === "nurse" || accountType === "doctor") &&
                (
                    !specialty ||
                    experience === "" ||
                    !Number.isInteger(Number(experience)) ||
                    Number(experience) < 0
                )
            ) {
                return res.status(400).json({
                    success: false,
                    message: "يرجى إدخال الاختصاص وسنوات الخبرة بشكل صحيح."
                });
            }

            if (accountType === "lab" && (!labName || !license)) {
                return res.status(400).json({
                    success: false,
                    message: "يرجى إدخال اسم المختبر ورقم الترخيص."
                });
            }

            if (!files.length) {
                return res.status(400).json({
                    success: false,
                    message: "يرجى إرفاق الوثائق المطلوبة."
                });
            }

            if (
                !password ||
                password.length < 8 ||
                password !== confirmPassword
            ) {
                return res.status(400).json({
                    success: false,
                    message: "كلمة المرور غير صحيحة أو غير متطابقة."
                });
            }
        }

        const existingUser = db.prepare(
            "SELECT id FROM users WHERE phone = ?"
        ).get(phone);

        if (existingUser) {
            return res.status(409).json({
                success: false,
                message: "رقم الهاتف مسجل مسبقاً."
            });
        }

        const hashedPassword = isProfessional
            ? await bcrypt.hash(password, 12)
            : null;

        const status = isProfessional ? "pending" : "active";

        db.exec("BEGIN TRANSACTION");

        try {
            const result = db.prepare(`
                INSERT INTO users (
                    fullName,
                    phone,
                    accountType,
                    password,
                    status,
                    gender,
                    address
                )
                VALUES (?, ?, ?, ?, ?, ?, ?)
            `).run(
                fullName.trim(),
                phone,
                accountType,
                hashedPassword,
                status,
                gender || null,
                address || null
            );

            const userId = Number(result.lastInsertRowid);

            if (isProfessional) {
                db.prepare(`
                    INSERT INTO professional_profiles (
                        userId,
                        specialty,
                        qualification,
                        experience,
                        services,
                        availability,
                        labName,
                        license
                    )
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                `).run(
                    userId,
                    specialty || null,
                    qualification || null,
                    experience === "" ? null : Number(experience),
                    services,
                    availability,
                    labName || null,
                    license || null
                );

                const documentStatement = db.prepare(`
                    INSERT INTO professional_documents (
                        userId,
                        fileName,
                        filePath
                    )
                    VALUES (?, ?, ?)
                `);

                for (const file of files) {
                    documentStatement.run(
                        userId,
                        file.originalname,
                        file.path
                    );
                }
            }

            db.exec("COMMIT");

            return res.status(201).json({
                success: true,
                message: isProfessional
                    ? "تم استلام طلب التسجيل، وهو الآن قيد مراجعة الإدارة."
                    : "تم إنشاء حساب المريض بنجاح.",
                status: status
            });

        } catch (databaseError) {
            db.exec("ROLLBACK");
            throw databaseError;
        }

    } catch (error) {
        console.error("Registration error:", error);

        return res.status(500).json({
            success: false,
            message: "حدث خطأ أثناء التسجيل. يرجى المحاولة لاحقاً."
        });
    }
});

// تسجيل الدخول وإنشاء جلسة
app.post("/api/login", async (req, res) => {
    try {
        const { accountType, phone, password } = req.body;

        const allowedAccounts = ["patient", "nurse", "doctor", "lab"];

        if (!allowedAccounts.includes(accountType)) {
            return res.status(400).json({
                success: false,
                message: "نوع الحساب غير صحيح."
            });
        }

        if (!/^07\d{9}$/.test(phone || "")) {
            return res.status(400).json({
                success: false,
                message: "رقم الهاتف غير صحيح."
            });
        }

        const user = db.prepare(`
            SELECT id, fullName, phone, accountType, password, status
            FROM users
            WHERE phone = ? AND accountType = ?
        `).get(phone, accountType);

        if (!user) {
            return res.status(401).json({
                success: false,
                message: "بيانات تسجيل الدخول غير صحيحة."
            });
        }

        if (accountType === "patient") {
            if (user.status !== "active") {
                return res.status(403).json({
                    success: false,
                    message: "الحساب غير نشط."
                });
            }
        } else {
            if (!password || !user.password) {
                return res.status(401).json({
                    success: false,
                    message: "رقم الهاتف أو كلمة المرور غير صحيحة."
                });
            }

            const passwordMatch = await bcrypt.compare(
                password,
                user.password
            );

            if (!passwordMatch) {
                return res.status(401).json({
                    success: false,
                    message: "رقم الهاتف أو كلمة المرور غير صحيحة."
                });
            }

            if (user.status === "pending") {
                return res.status(403).json({
                    success: false,
                    message: "حسابك قيد مراجعة الإدارة."
                });
            }

            if (user.status !== "approved" && user.status !== "active") {
                return res.status(403).json({
                    success: false,
                    message: "لم تتم الموافقة على حسابك."
                });
            }
        }

        // إنشاء جلسة جديدة بعد نجاح التحقق
        const sessionToken = createSession(user.id);

        return res.json({
            success: true,
            message: "تم تسجيل الدخول بنجاح.",
            token: sessionToken,
            user: {
                id: user.id,
                fullName: user.fullName,
                phone: user.phone,
                accountType: user.accountType,
                status: user.status
            }
        });

    } catch (error) {
        console.error("Login error:", error);

        return res.status(500).json({
            success: false,
            message: "حدث خطأ أثناء تسجيل الدخول."
        });
    }
});

// جلب بيانات الحساب الحالي فقط
app.get("/api/me", authenticateToken, (req, res) => {
    try {
        const user = req.user;

        let professionalInfo = null;

        if (user.accountType !== "patient") {
            professionalInfo = db.prepare(`
                SELECT
                    specialty,
                    qualification,
                    experience,
                    services,
                    availability,
                    labName
                FROM professional_profiles
                WHERE userId = ?
            `).get(user.id) || null;
        }

        return res.json({
            success: true,
            user: user,
            professionalInfo: professionalInfo
        });

    } catch (error) {
        console.error("Profile error:", error);

        return res.status(500).json({
            success: false,
            message: "تعذر جلب بيانات الحساب."
        });
    }
});

// تسجيل الخروج وإنهاء الجلسة
app.post("/api/logout", authenticateToken, (req, res) => {
    try {
        db.prepare(`
            DELETE FROM user_sessions
            WHERE sessionToken = ?
        `).run(req.sessionToken);

        return res.json({
            success: true,
            message: "تم تسجيل الخروج بنجاح."
        });

    } catch (error) {
        console.error("Logout error:", error);

        return res.status(500).json({
            success: false,
            message: "تعذر تسجيل الخروج."
        });
    }
});

// معالجة أخطاء رفع الملفات والأخطاء الأخرى
app.use((error, req, res, next) => {
    console.error(error.message);

    res.status(400).json({
        success: false,
        message: error.message || "تعذر تنفيذ الطلب."
    });
});

// تشغيل الخادم
app.listen(PORT, () => {
    console.log(`AFIYA server: http://localhost:${PORT}`);
});