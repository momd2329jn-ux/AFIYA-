const loginForm = document.getElementById("loginForm");
const loginMessage = document.getElementById("loginMessage");

const accountType = document.getElementById("accountType");
const passwordGroup = document.getElementById("passwordGroup");
const passwordInput = document.getElementById("loginPassword");

// إظهار كلمة المرور للحسابات المهنية فقط
accountType.addEventListener("change", function () {
    if (this.value === "patient") {
        passwordGroup.style.display = "none";
        passwordInput.required = false;
        passwordInput.value = "";
    } else {
        passwordGroup.style.display = "flex";
        passwordInput.required = true;
    }
});

// تسجيل الدخول
loginForm.addEventListener("submit", async function (event) {
    event.preventDefault();

    const phone = document.getElementById("loginPhone").value.trim();
    const type = accountType.value;
    const password = passwordInput.value;

    if (!type) {
        showLoginMessage("يرجى اختيار نوع الحساب.", "error");
        return;
    }

    if (!/^07\d{9}$/.test(phone)) {
        showLoginMessage("يرجى إدخال رقم هاتف عراقي صحيح.", "error");
        return;
    }

    if (type !== "patient" && password.length < 8) {
        showLoginMessage("يرجى إدخال كلمة المرور بشكل صحيح.", "error");
        return;
    }

    const submitButton = loginForm.querySelector("button[type='submit']");

    submitButton.disabled = true;
    submitButton.textContent = "جارٍ التحقق...";

    try {
        const response = await fetch("http://localhost:3000/api/login", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                accountType: type,
                phone: phone,
                password: password
            })
        });

        const result = await response.json();

        if (!response.ok) {
            showLoginMessage(result.message, "error");
            return;
        }

        // حفظ جلسة تسجيل الدخول في علامة التبويب الحالية
        sessionStorage.setItem("afiyaToken", result.token);

        showLoginMessage("تم تسجيل الدخول بنجاح. جارٍ فتح حسابك...", "success");

        // الانتقال إلى صفحة حسابي
        setTimeout(() => {
            window.location.href = "account.html";
        }, 700);

    } catch (error) {
        console.error("Login error:", error);

        showLoginMessage(
            "تعذر الاتصال بخادم عافية. تأكدي من تشغيل الخادم.",
            "error"
        );
    } finally {
        submitButton.disabled = false;
        submitButton.textContent = "تسجيل الدخول";
    }
});

// عرض رسائل تسجيل الدخول
function showLoginMessage(message, type) {
    loginMessage.textContent = message;
    loginMessage.className = "login-message show " + type;
}