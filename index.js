const TelegramBot = require("node-telegram-bot-api");
const http = require("http");

const token = process.env.TELEGRAM_BOT_TOKEN || process.env.BOT_TOKEN;
const ADMIN_CHAT_ID = process.env.ADMIN_CHAT_ID || "";
const PORT = process.env.PORT || 3000;

if (!token) {
    console.error("TELEGRAM_BOT_TOKEN environment variable is required.");
    process.exit(1);
}

const bot = new TelegramBot(token, { polling: false });

const CATEGORIES = [
    {
        name: "🍔 Burgerlar",
        products: [
            { id: "classic_burger", name: "Classic Burger", emoji: "🍔", price: 25000, desc: "Mol go'shti, salat, pomidor, sous" },
            { id: "double_burger", name: "Double Burger", emoji: "🍔", price: 38000, desc: "2x mol go'shti, pishloq, sous" },
            { id: "chicken_burger", name: "Chicken Burger", emoji: "🍗", price: 28000, desc: "Tovuq filesi, salat, mayo" },
            { id: "veggie_burger", name: "Veggie Burger", emoji: "🥗", price: 22000, desc: "Sabzavotli, pishloqli" },
        ],
    },
    {
        name: "🍕 Pizzalar",
        products: [
            { id: "margarita", name: "Margarita", emoji: "🍕", price: 45000, desc: "Tomat sous, mozzarella, baziliq" },
            { id: "pepperoni", name: "Pepperoni", emoji: "🍕", price: 55000, desc: "Pepperoni, mozzarella" },
            { id: "bbq_chicken", name: "BBQ Chicken", emoji: "🍕", price: 58000, desc: "Tovuq, BBQ sous, piyoz" },
            { id: "four_cheese", name: "4 Cheese", emoji: "🧀", price: 60000, desc: "To'rt xil pishloq" },
        ],
    },
    {
        name: "🌮 Fastfood",
        products: [
            { id: "hotdog", name: "Hot Dog", emoji: "🌭", price: 15000, desc: "Sosiska, gorchitsa, ketchup" },
            { id: "shawarma", name: "Shawarma", emoji: "🌯", price: 30000, desc: "Tovuq, sabzavot, sous" },
            { id: "fries", name: "French Fries", emoji: "🍟", price: 18000, desc: "Katta porsiya kartoshka fri" },
            { id: "nuggets", name: "Nuggets x8", emoji: "🍗", price: 22000, desc: "8 ta tovuq nuggets" },
        ],
    },
    {
        name: "🥗 Salatlar",
        products: [
            { id: "cezar", name: "Cezar Salat", emoji: "🥗", price: 32000, desc: "Romaine, parmezan, krutonlar" },
            { id: "grek", name: "Grek Salat", emoji: "🥗", price: 28000, desc: "Tomat, bodring, feta, zaytun" },
            { id: "olivier", name: "Olivier", emoji: "🥗", price: 25000, desc: "Klassik olivier salat" },
        ],
    },
    {
        name: "🥤 Ichimliklar",
        products: [
            { id: "cola", name: "Cola 0.5L", emoji: "🥤", price: 8000, desc: "Sovuq Coca-Cola" },
            { id: "sprite", name: "Sprite 0.5L", emoji: "🥤", price: 8000, desc: "Sovuq Sprite" },
            { id: "limonad", name: "Limonad", emoji: "🍹", price: 12000, desc: "Uy limonadi" },
            { id: "tea", name: "Choy", emoji: "☕", price: 5000, desc: "Ko'k yoki qora choy" },
            { id: "coffee", name: "Kofe", emoji: "☕", price: 15000, desc: "Espresso / Americano" },
        ],
    },
    {
        name: "🍰 Desertlar",
        products: [
            { id: "tiramisu", name: "Tiramisu", emoji: "🍰", price: 35000, desc: "Italyan deserti" },
            { id: "cake", name: "Shokoladli tort", emoji: "🎂", price: 28000, desc: "Bir bo'lak tort" },
            { id: "ice_cream", name: "Dondurma", emoji: "🍦", price: 15000, desc: "Vanil yoki shokolad" },
        ],
    },
];

const PROMO_CODES = {
    CHEGIRMA10: 10,
    YANGI20: 20,
    VIP30: 30,
};

const products = new Map(CATEGORIES.flatMap((category) => category.products.map((product) => [product.id, product])));
const carts = new Map();
const states = new Map();
const profiles = new Map();
const orders = new Map();
const allOrders = new Map();
const pendingCheckout = new Map();
let orderCounter = 1000;

const BUTTONS = {
    menu: "📋 Menyu",
    cart: "🛒 Savat",
    orders: "📦 Buyurtmalarim",
    promo: "⭐ Aksiya",
    location: "📍 Manzilimiz",
    contact: "☎️ Bog'lanish",
    profile: "⚙️ Profil",
    about: "ℹ️ Haqida",
    home: "🏠 Bosh sahifa",
};

function mainKeyboard() {
    return {
        reply_markup: {
            keyboard: [
                [BUTTONS.menu, BUTTONS.cart],
                [BUTTONS.orders, BUTTONS.promo],
                [BUTTONS.location, BUTTONS.contact],
                [BUTTONS.profile, BUTTONS.about],
            ],
            resize_keyboard: true,
        },
    };
}

function formatPrice(price) {
    return `${price.toLocaleString("uz-UZ")} so'm`;
}

function getCart(chatId) {
    if (!carts.has(chatId)) {
        carts.set(chatId, { items: new Map(), promo: null });
    }

    return carts.get(chatId);
}

function getProfile(chatId) {
    if (!profiles.has(chatId)) {
        profiles.set(chatId, {});
    }

    return profiles.get(chatId);
}

function getUserOrders(chatId) {
    if (!orders.has(chatId)) {
        orders.set(chatId, []);
    }

    return orders.get(chatId);
}

function getCartSubtotal(chatId) {
    const cart = getCart(chatId);
    let total = 0;

    for (const [productId, qty] of cart.items.entries()) {
        total += products.get(productId).price * qty;
    }

    return total;
}

function getCartSummary(chatId) {
    const cart = getCart(chatId);
    const subtotal = getCartSubtotal(chatId);
    const discount = cart.promo ? Math.floor((subtotal * cart.promo.discount) / 100) : 0;
    const total = subtotal - discount;

    return { subtotal, discount, total, promo: cart.promo };
}

function cartText(chatId) {
    const cart = getCart(chatId);

    if (!cart.items.size) {
        return "🛒 Savat bo'sh.\n\n📋 Menyu bo'limidan taom tanlang.";
    }

    const lines = ["🛒 Sizning savatingiz:", ""];
    let index = 1;

    for (const [productId, qty] of cart.items.entries()) {
        const product = products.get(productId);
        lines.push(`${index}. ${product.emoji} ${product.name} x${qty} = ${formatPrice(product.price * qty)}`);
        index += 1;
    }

    const summary = getCartSummary(chatId);
    lines.push("");
    lines.push(`Jami: ${formatPrice(summary.subtotal)}`);

    if (summary.promo) {
        lines.push(`Promo: ${summary.promo.code} (-${summary.promo.discount}%)`);
        lines.push(`Chegirma: -${formatPrice(summary.discount)}`);
        lines.push(`To'lov: ${formatPrice(summary.total)}`);
    }

    return lines.join("\n");
}

function cartKeyboard(chatId) {
    const cart = getCart(chatId);
    const rows = [];

    for (const [productId, qty] of cart.items.entries()) {
        const product = products.get(productId);
        rows.push([
            { text: "➖", callback_data: `dec:${productId}` },
            { text: `${product.emoji} ${product.name} x${qty}`, callback_data: "noop" },
            { text: "➕", callback_data: `add:${productId}` },
        ]);
    }

    if (!cart.items.size) {
        rows.push([{ text: "📋 Menyuga o'tish", callback_data: "menu" }]);
        return { inline_keyboard: rows };
    }

    rows.push([
        { text: "✅ Buyurtma berish", callback_data: "checkout" },
        { text: "🎟 Promo kod", callback_data: "promo" },
    ]);
    rows.push([
        { text: "📋 Yana taom qo'shish", callback_data: "menu" },
        { text: "🗑 Tozalash", callback_data: "clear_cart" },
    ]);

    return { inline_keyboard: rows };
}

function menuKeyboard() {
    return {
        inline_keyboard: CATEGORIES.map((category, index) => [
            { text: category.name, callback_data: `cat:${index}` },
        ]).concat([[{ text: "🛒 Savat", callback_data: "cart" }]]),
    };
}

function productsKeyboard(categoryIndex) {
    const category = CATEGORIES[categoryIndex];
    const rows = category.products.map((product) => [
        { text: `${product.emoji} ${product.name} - ${formatPrice(product.price)}`, callback_data: `add:${product.id}` },
    ]);

    rows.push([
        { text: "⬅️ Kategoriyalar", callback_data: "menu" },
        { text: "🛒 Savat", callback_data: "cart" },
    ]);

    return { inline_keyboard: rows };
}

async function sendMenu(chatId) {
    return bot.sendMessage(chatId, "📋 Kategoriyani tanlang:", {
        reply_markup: menuKeyboard(),
    });
}

async function sendCart(chatId) {
    return bot.sendMessage(chatId, cartText(chatId), {
        reply_markup: cartKeyboard(chatId),
    });
}

async function editOrSend(query, text, replyMarkup) {
    const chatId = query.message.chat.id;

    try {
        return await bot.editMessageText(text, {
            chat_id: chatId,
            message_id: query.message.message_id,
            reply_markup: replyMarkup,
        });
    } catch (error) {
        if (!error.message.includes("message is not modified")) {
            return bot.sendMessage(chatId, text, { reply_markup: replyMarkup });
        }
    }
}

async function answer(query, text) {
    return bot.answerCallbackQuery(query.id, text ? { text } : undefined).catch(() => {});
}

function setState(chatId, state) {
    states.set(chatId, state);
}

function clearState(chatId) {
    states.delete(chatId);
}

function addToCart(chatId, productId) {
    const cart = getCart(chatId);
    const qty = cart.items.get(productId) || 0;
    cart.items.set(productId, qty + 1);
}

function decreaseFromCart(chatId, productId) {
    const cart = getCart(chatId);
    const qty = cart.items.get(productId) || 0;

    if (qty <= 1) {
        cart.items.delete(productId);
        return;
    }

    cart.items.set(productId, qty - 1);
}

function clearCart(chatId) {
    carts.set(chatId, { items: new Map(), promo: null });
}

function askPhone(chatId) {
    setState(chatId, "awaiting_phone");
    return bot.sendMessage(chatId, "📱 Telefon raqamingizni kiriting yoki tugmani bosing:", {
        reply_markup: {
            keyboard: [[{ text: "📱 Raqamni ulashish", request_contact: true }]],
            resize_keyboard: true,
        },
    });
}

function askAddress(chatId) {
    setState(chatId, "awaiting_address");
    return bot.sendMessage(chatId, "📍 Yetkazib berish manzilini kiriting:");
}

function askPayment(chatId, deliveryType) {
    return bot.sendMessage(chatId, "💳 To'lov usulini tanlang:", {
        reply_markup: {
            inline_keyboard: [
                [
                    { text: "💵 Naqd", callback_data: `pay:cash:${deliveryType}` },
                    { text: "💳 Karta", callback_data: `pay:card:${deliveryType}` },
                ],
                [
                    { text: "📱 Click", callback_data: `pay:click:${deliveryType}` },
                    { text: "📱 Payme", callback_data: `payme:${deliveryType}` },
                ],
            ],
        },
    });
}

function continueCheckout(chatId) {
    const deliveryType = pendingCheckout.get(chatId);
    const profile = getProfile(chatId);

    if (!deliveryType) {
        return;
    }

    if (deliveryType === "delivery" && !profile.phone) {
        return askPhone(chatId);
    }

    if (deliveryType === "delivery" && !profile.address) {
        return askAddress(chatId);
    }

    clearState(chatId);
    return askPayment(chatId, deliveryType);
}

function savePhone(chatId, phone) {
    const profile = getProfile(chatId);
    profile.phone = phone;
    clearState(chatId);
    bot.sendMessage(chatId, `✅ Telefon saqlandi: ${phone}`, mainKeyboard());
    return continueCheckout(chatId);
}

function saveAddress(chatId, address) {
    const profile = getProfile(chatId);
    profile.address = address;
    clearState(chatId);
    bot.sendMessage(chatId, `✅ Manzil saqlandi: ${address}`, mainKeyboard());
    return continueCheckout(chatId);
}

function formatDate(date = new Date()) {
    return new Intl.DateTimeFormat("uz-UZ", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
    }).format(date);
}

function notifyAdmin(text, options = {}) {
    if (!ADMIN_CHAT_ID) {
        return Promise.resolve();
    }

    return bot.sendMessage(ADMIN_CHAT_ID, text, options).catch(() => {});
}

function placeOrder(chatId, payMethod, deliveryType) {
    const cart = getCart(chatId);

    if (!cart.items.size) {
        return bot.sendMessage(chatId, "🛒 Savat bo'sh.", mainKeyboard());
    }

    const summary = getCartSummary(chatId);
    const deliveryFee = deliveryType === "delivery" && summary.total < 50000 ? 10000 : 0;
    const finalTotal = summary.total + deliveryFee;
    const profile = getProfile(chatId);
    const orderId = ++orderCounter;
    const date = formatDate();
    const payNames = { cash: "Naqd", card: "Karta", click: "Click", payme: "Payme" };

    const orderItems = [...cart.items.entries()].map(([productId, qty]) => ({
        ...products.get(productId),
        qty,
    }));

    const order = {
        id: orderId,
        chatId,
        items: orderItems,
        total: finalTotal,
        status: "pending",
        statusText: "⏳ Kutilmoqda",
        date,
        deliveryType,
        payMethod,
        profile: { ...profile },
        promo: cart.promo,
        deliveryFee,
        discount: summary.discount,
    };

    allOrders.set(String(orderId), order);
    getUserOrders(chatId).push(order);
    clearCart(chatId);
    pendingCheckout.delete(chatId);

    const lines = [
        `🎉 Buyurtma #${orderId} qabul qilindi!`,
        "",
        `Sana: ${date}`,
        `Tur: ${deliveryType === "delivery" ? "Yetkazib berish" : "Olib ketish"}`,
        `To'lov: ${payNames[payMethod]}`,
    ];

    if (deliveryType === "delivery") {
        lines.push(`Manzil: ${profile.address || "-"}`);
    }

    lines.push("", "Tarkib:");
    orderItems.forEach((item) => {
        lines.push(`• ${item.emoji} ${item.name} x${item.qty} = ${formatPrice(item.price * item.qty)}`);
    });

    if (order.promo) {
        lines.push(`Promo: ${order.promo.code} (-${order.promo.discount}%)`);
        lines.push(`Chegirma: -${formatPrice(order.discount)}`);
    }

    if (deliveryFee) {
        lines.push(`Yetkazib berish: ${formatPrice(deliveryFee)}`);
    }

    lines.push("", `Jami: ${formatPrice(finalTotal)}`);
    lines.push(deliveryType === "delivery" ? "Taxminiy vaqt: 30-60 daqiqa" : "Tayyor bo'lish vaqti: 20-30 daqiqa");

    bot.sendMessage(chatId, lines.join("\n"), mainKeyboard());

    const adminLines = [
        `🔔 YANGI BUYURTMA #${orderId}`,
        "",
        `Foydalanuvchi: ${chatId}`,
        `Tel: ${profile.phone || "-"}`,
        `Manzil: ${profile.address || "-"}`,
        `Tur: ${deliveryType === "delivery" ? "Yetkazib berish" : "Olib ketish"}`,
        `To'lov: ${payNames[payMethod]}`,
        "",
        "Buyurtma:",
    ];

    orderItems.forEach((item) => {
        adminLines.push(`• ${item.name} x${item.qty} = ${formatPrice(item.price * item.qty)}`);
    });
    adminLines.push("", `Jami: ${formatPrice(finalTotal)}`);

    return notifyAdmin(adminLines.join("\n"), {
        reply_markup: {
            inline_keyboard: [statusButtons(orderId)],
        },
    });
}

function statusButtons(orderId) {
    return [
        { text: "✅ Qabul", callback_data: `status:${orderId}:accepted` },
        { text: "👨‍🍳 Tayyorlanmoqda", callback_data: `status:${orderId}:cooking` },
        { text: "🚚 Yo'lda", callback_data: `status:${orderId}:delivered` },
        { text: "✔️ Yetkazildi", callback_data: `status:${orderId}:done` },
    ];
}

function remainingStatusButtons(orderId, currentStatus) {
    const names = {
        accepted: "✅ Qabul",
        cooking: "👨‍🍳 Tayyorlanmoqda",
        delivered: "🚚 Yo'lda",
        done: "✔️ Yetkazildi",
    };

    return [
        Object.keys(names)
            .filter((status) => status !== currentStatus)
            .map((status) => ({ text: names[status], callback_data: `status:${orderId}:${status}` })),
    ];
}

function showStart(msg) {
    const name = msg.from.first_name || "Mehmon";

    return bot.sendMessage(
        msg.chat.id,
        `👋 Salom, ${name}!\n\n🍽 Lazzat Restaurant botiga xush kelibsiz!\n\nIsh vaqti: 10:00 - 23:00\nManzil: Toshkent sh., Mustaqillik ko'chasi 15`,
        mainKeyboard()
    );
}

function showOrders(chatId) {
    const userOrders = getUserOrders(chatId);

    if (!userOrders.length) {
        return bot.sendMessage(chatId, "📦 Hali buyurtma bermadingiz.", mainKeyboard());
    }

    const lines = ["📦 Buyurtmalar tarixi:", ""];
    userOrders.slice(-5).reverse().forEach((order) => {
        lines.push(`#${order.id} - ${order.statusText}`);
        lines.push(`${order.date}`);
        lines.push(`${formatPrice(order.total)}`);
        lines.push("");
    });

    return bot.sendMessage(chatId, lines.join("\n"), mainKeyboard());
}

function showPromo(chatId) {
    return bot.sendMessage(
        chatId,
        "🎉 Aksiyalar:\n\nCHEGIRMA10 - 10% chegirma\nYANGI20 - 20% chegirma\nVIP30 - 30% chegirma\n\nPromo kodni savat ichidagi 🎟 Promo kod tugmasi orqali kiriting.",
        mainKeyboard()
    );
}

function showLocation(chatId) {
    bot.sendMessage(
        chatId,
        "📍 Lazzat Restaurant\n\nManzil: Toshkent sh., Mustaqillik ko'chasi 15\nMetro: Mustaqillik maydoni\nIsh vaqti: 10:00 - 23:00"
    );

    return bot.sendLocation(chatId, 41.2995, 69.2401);
}

function showContact(chatId) {
    return bot.sendMessage(chatId, "☎️ Bog'lanish:\n\nTelefon: +998 71 123-45-67\nYetkazib berish: +998 90 123-45-67\nTelegram: @lazzat_restaurant", {
        reply_markup: {
            inline_keyboard: [[
                { text: "💬 Fikr bildirish", callback_data: "feedback" },
                { text: "☎️ Qo'ng'iroq", url: "tel:+998711234567" },
            ]],
        },
    });
}

function showProfile(chatId) {
    const profile = getProfile(chatId);

    return bot.sendMessage(
        chatId,
        `👤 Profil:\n\nIsm: ${profile.name || "-"}\nTelefon: ${profile.phone || "-"}\nManzil: ${profile.address || "-"}\nBuyurtmalar: ${getUserOrders(chatId).length} ta`,
        {
            reply_markup: {
                inline_keyboard: [
                    [
                        { text: "✏️ Ism", callback_data: "edit:name" },
                        { text: "📱 Telefon", callback_data: "edit:phone" },
                    ],
                    [{ text: "📍 Manzil", callback_data: "edit:address" }],
                ],
            },
        }
    );
}

function showAbout(chatId) {
    return bot.sendMessage(
        chatId,
        "ℹ️ Lazzat Restaurant haqida:\n\n2015-yildan beri mazali taomlar tayyorlaymiz.\n\n✅ Yangi mahsulotlar\n✅ Tez yetkazib berish\n✅ Qulay narxlar\n\nYetkazib berish: 10,000 so'm\n50,000 so'mdan yuqori buyurtmalarda bepul.",
        mainKeyboard()
    );
}

function handleState(msg, state) {
    const chatId = msg.chat.id;
    const text = (msg.text || "").trim();

    if (state === "awaiting_phone") {
        if (msg.contact?.phone_number) {
            return savePhone(chatId, msg.contact.phone_number);
        }

        if (/^\+?[\d\s-]{9,17}$/.test(text)) {
            return savePhone(chatId, text);
        }

        return bot.sendMessage(chatId, "❗ Telefon raqam noto'g'ri. Masalan: +998901234567");
    }

    if (state === "awaiting_address") {
        if (text.length < 5) {
            return bot.sendMessage(chatId, "❗ Manzilni to'liqroq yozing.");
        }

        return saveAddress(chatId, text);
    }

    if (state === "awaiting_promo") {
        const code = text.toUpperCase();
        const discount = PROMO_CODES[code];
        clearState(chatId);

        if (!discount) {
            return bot.sendMessage(chatId, "❌ Promo kod topilmadi.", mainKeyboard());
        }

        const cart = getCart(chatId);
        cart.promo = { code, discount };

        return bot.sendMessage(chatId, `🎟 Promo kod qabul qilindi: ${code} (-${discount}%)`, mainKeyboard());
    }

    if (state === "awaiting_feedback") {
        clearState(chatId);
        notifyAdmin(`💬 Yangi fikr:\n\nFoydalanuvchi: ${chatId}\n\n${text}`);
        return bot.sendMessage(chatId, "✅ Fikringiz uchun rahmat!", mainKeyboard());
    }

    if (state === "awaiting_name") {
        const profile = getProfile(chatId);
        profile.name = text;
        clearState(chatId);
        return bot.sendMessage(chatId, `✅ Ism saqlandi: ${text}`, mainKeyboard());
    }
}

bot.setMyCommands([
    { command: "/start", description: "Boshlash" },
    { command: "/menu", description: "Menyu" },
    { command: "/cart", description: "Savat" },
    { command: "/orders", description: "Buyurtmalarim" },
]);

bot.on("message", (msg) => {
    const chatId = msg.chat.id;
    const text = (msg.text || "").trim();
    const state = states.get(chatId);

    if (state) {
        return handleState(msg, state);
    }

    if (text === "/start" || text === BUTTONS.home) return showStart(msg);
    if (text === "/menu" || text === BUTTONS.menu) return sendMenu(chatId);
    if (text === "/cart" || text === BUTTONS.cart) return sendCart(chatId);
    if (text === "/orders" || text === BUTTONS.orders) return showOrders(chatId);
    if (text === BUTTONS.promo) return showPromo(chatId);
    if (text === BUTTONS.location) return showLocation(chatId);
    if (text === BUTTONS.contact) return showContact(chatId);
    if (text === BUTTONS.profile) return showProfile(chatId);
    if (text === BUTTONS.about) return showAbout(chatId);

    return bot.sendMessage(chatId, "Bu komanda mavjud emas ❌\nMenyudan foydalaning 👇", mainKeyboard());
});

bot.on("callback_query", async (query) => {
    const chatId = query.message.chat.id;
    const data = query.data;
    const [action, value, extra] = data.split(":");

    if (data === "noop") {
        return answer(query);
    }

    if (data === "menu") {
        await answer(query);
        return editOrSend(query, "📋 Kategoriyani tanlang:", menuKeyboard());
    }

    if (data === "cart") {
        await answer(query);
        return editOrSend(query, cartText(chatId), cartKeyboard(chatId));
    }

    if (action === "cat") {
        const categoryIndex = Number(value);
        const category = CATEGORIES[categoryIndex];
        await answer(query);

        if (!category) {
            return editOrSend(query, "Kategoriya topilmadi.", menuKeyboard());
        }

        return editOrSend(query, `${category.name}\nTaomni tanlang:`, productsKeyboard(categoryIndex));
    }

    if (action === "add" && products.has(value)) {
        addToCart(chatId, value);
        await answer(query, `${products.get(value).name} savatga qo'shildi`);
        return editOrSend(query, cartText(chatId), cartKeyboard(chatId));
    }

    if (action === "dec" && products.has(value)) {
        decreaseFromCart(chatId, value);
        await answer(query, "Miqdor yangilandi");
        return editOrSend(query, cartText(chatId), cartKeyboard(chatId));
    }

    if (data === "clear_cart") {
        clearCart(chatId);
        await answer(query, "Savat tozalandi");
        return editOrSend(query, cartText(chatId), cartKeyboard(chatId));
    }

    if (data === "promo") {
        setState(chatId, "awaiting_promo");
        await answer(query);
        return bot.sendMessage(chatId, "🎟 Promo kodni kiriting:");
    }

    if (data === "checkout") {
        if (!getCart(chatId).items.size) {
            await answer(query, "Savat bo'sh");
            return editOrSend(query, cartText(chatId), cartKeyboard(chatId));
        }

        await answer(query);
        return bot.sendMessage(chatId, "🚚 Buyurtma turini tanlang:", {
            reply_markup: {
                inline_keyboard: [[
                    { text: "🚚 Yetkazib berish", callback_data: "delivery" },
                    { text: "🏃 Olib ketish", callback_data: "pickup" },
                ]],
            },
        });
    }

    if (data === "delivery" || data === "pickup") {
        pendingCheckout.set(chatId, data);
        await answer(query);
        return continueCheckout(chatId);
    }

    if (action === "pay" || action === "payme") {
        const payMethod = action === "payme" ? "payme" : value;
        const deliveryType = action === "payme" ? value : extra;
        await answer(query, "Buyurtma qabul qilindi");
        return placeOrder(chatId, payMethod, deliveryType);
    }

    if (data === "feedback") {
        setState(chatId, "awaiting_feedback");
        await answer(query);
        return bot.sendMessage(chatId, "💬 Fikr yoki taklifingizni yozing:");
    }

    if (action === "edit") {
        await answer(query);

        if (value === "name") {
            setState(chatId, "awaiting_name");
            return bot.sendMessage(chatId, "✏️ Ismingizni kiriting:");
        }

        if (value === "phone") {
            return askPhone(chatId);
        }

        if (value === "address") {
            return askAddress(chatId);
        }
    }

    if (action === "status") {
        const orderId = value;
        const newStatus = extra;
        const order = allOrders.get(orderId);
        const statusNames = {
            accepted: "✅ Qabul qilindi",
            cooking: "👨‍🍳 Tayyorlanmoqda",
            delivered: "🚚 Yo'lda",
            done: "✔️ Yetkazildi",
        };

        await answer(query);

        if (!order || !statusNames[newStatus]) {
            return;
        }

        order.status = newStatus;
        order.statusText = statusNames[newStatus];

        bot.sendMessage(order.chatId, `📦 Buyurtma #${orderId} yangilandi!\n\n${statusNames[newStatus]}`);
        return bot.editMessageReplyMarkup({
            inline_keyboard: remainingStatusButtons(orderId, newStatus),
        }, { chat_id: chatId, message_id: query.message.message_id }).catch(() => {});
    }

    return answer(query, "Noma'lum amal");
});

bot.on("polling_error", (error) => {
    console.error("Polling error:", error.message);
});

// HTTP server for health check (Render requirement) and Webhook processing
const server = http.createServer((req, res) => {
    if (req.method === "POST" && req.url === `/bot${token}`) {
        let body = "";
        req.on("data", (chunk) => {
            body += chunk.toString();
        });
        req.on("end", () => {
            try {
                const update = JSON.parse(body);
                bot.processUpdate(update);
            } catch (error) {
                console.error("Error processing update:", error.message);
            }
            res.writeHead(200, { "Content-Type": "text/plain" });
            res.end("OK");
        });
    } else if (req.method === "GET" && req.url === "/") {
        res.writeHead(200, { "Content-Type": "text/plain" });
        res.end("Lazzat Restaurant bot is running\n");
    } else {
        res.writeHead(404, { "Content-Type": "text/plain" });
        res.end("Not Found");
    }
});

server.listen(PORT, "0.0.0.0", () => {
    console.log(`Server listening on port ${PORT}`);
});

const RENDER_EXTERNAL_URL = process.env.RENDER_EXTERNAL_URL ? process.env.RENDER_EXTERNAL_URL.replace(/\/$/, "") : "";

if (RENDER_EXTERNAL_URL) {
    // Webhook mode for Render production
    const webhookUrl = `${RENDER_EXTERNAL_URL}/bot${token}`;
    bot.setWebHook(webhookUrl)
        .then(() => {
            console.log(`Webhook successfully set to: ${webhookUrl}`);
            console.log("Lazzat Restaurant bot ishga tushdi (Webhook rejimida)!");
        })
        .catch((error) => {
            console.error("Error setting webhook:", error.message);
        });
} else {
    // Polling mode for Local Development
    bot.deleteWebHook({ drop_pending_updates: true })
        .catch((error) => {
            console.error("Webhook cleanup error:", error.message);
        })
        .finally(() => {
            bot.startPolling({ restart: true });
            console.log("Lazzat Restaurant bot ishga tushdi (Polling rejimida)!");
        });
}
