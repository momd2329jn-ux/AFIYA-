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

// السماح بالاتصال من VS Code Live Server أثناء التطوير المحلي
app.use((req, res, next) => {
    const origin = req.headers.origin;

    if (origin && /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin)) {
        res.setHeader("Access-Control-Allow-Origin", origin);
        res.setHeader("Vary", "Origin");
    }

    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");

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

// الصفحة الرئيسية
app.get("/", (req, res) => {
    res.send("عافية AFIYA - الخادم يعمل بنجاح 🌿");
});

// اختبار قاعدة البيانات والخادم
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

        // التحقق من نوع الحساب
        const allowedAccounts = ["patient", "nurse", "doctor", "lab"];

        if (!allowedAccounts.includes(accountType)) {
            return res.status(400).json({
                success: false,
                message: "نوع الحساب غير صحيح."
            });
        }

        // التحقق من الاسم
        if (!fullName || fullName.trim().length < 3) {
            return res.status(400).json({
                success: false,
                message: "يرجى إدخال الاسم الكامل."
            });
        }

        // التحقق من الهاتف
        if (!/^07\d{9}$/.test(phone || "")) {
            return res.status(400).json({
                success: false,
                message: "رقم الهاتف غير صحيح."
            });
        }

        // التحقق من الحساب المهني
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
                (!specialty || experience === "" || !Number.isInteger(Number(experience)) || Number(experience) < 0)
            ) {
                return res.status(400).json({
                    success: false,
                    message: "يرجى إدخال الاختصاص وسنوات الخبرة بشكل صحيح."
                });
            }

            if (
                accountType === "lab" &&
                (!labName || !license)
            ) {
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

        // التأكد من عدم تكرار رقم الهاتف
        const existingUser = db.prepare(
            "SELECT id FROM users WHERE phone = ?"
        ).get(phone);

        if (existingUser) {
            return res.status(409).json({
                success: false,
                message: "رقم الهاتف مسجل مسبقاً."
            });
        }

        // تشفير كلمة المرور للحسابات المهنية
        const hashedPassword = isProfessional
            ? await bcrypt.hash(password, 12)
            : null;

        // حالة الحساب
        const status = isProfessional ? "pending" : "active";

        // حفظ الحساب والبيانات المرتبطة به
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
                    accountType === "lab" ? null : Number(experience),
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

        res.status(500).json({
            success: false,
            message: "حدث خطأ أثناء التسجيل. يرجى المحاولة لاحقاً."
        });
    }
});

// معالجة أخطاء رفع الملفات
app.use((error, req, res, next) => {
    console.error(error.message);

    res.status(400).json({
        success: false,
        message: error.message || "تعذر رفع الملفات."
    });
});

// تشغيل الخادم
app.listen(PORT, () => {
    console.log(`AFIYA server: http://localhost:${PORT}`);
});