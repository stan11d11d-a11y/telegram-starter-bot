import { Bot, InlineKeyboard } from "grammy"; import fs from "node:fs"; import path from "node:path";
const TOKEN =
process.env.TELEGRAM_BOT_TOKEN ||
process.env.BOT_TOKEN ||
process.env.TELEGRAM_TOKEN;

const ADMIN_ID = 1071817373;
const TZ = "Europe/Berlin";
const DB_FILE = path.join(process.cwd(), "posts-data.json");

if (!TOKEN) {
throw new Error("Не найден TELEGRAM_BOT_TOKEN");
}

const bot = new Bot(TOKEN);

let db = {
channels: [],
posts: [],
nextId: 1
};

const states = new Map();
let publishing = false;

function loadDatabase() {
try {
if (fs.existsSync(DB_FILE)) {
const saved = JSON.parse(fs.readFileSync(DB_FILE, "utf8"));
db.channels = Array.isArray(saved.channels) ? saved.channels : [];
db.posts = Array.isArray(saved.posts) ? saved.posts : [];
db.nextId = Number(saved.nextId) || 1;
}
} catch (error) {
console.error("Ошибка чтения базы:", error);
}
}

function saveDatabase() {
const tempFile = DB_FILE + ".tmp";
fs.writeFileSync(tempFile, JSON.stringify(db, null, 2));
fs.renameSync(tempFile, DB_FILE);
}

loadDatabase();

function isAdmin(ctx) {
return ctx.from?.id === ADMIN_ID;
}

function menuKeyboard() {
return {
keyboard: [
["📝 Создать пост", "📅 Расписание"],
["📢 Мои каналы", "➕ Добавить канал"],
["❌ Отменить пост", "ℹ️ Помощь"]
],
resize_keyboard: true
};
}

async function showMenu(ctx) {
await ctx.reply(
"🤖 Мой Постинг\n\nВыбери нужное действие:",
{ reply_markup: menuKeyboard() }
);
}

function dateText(timestamp) {
return new Intl.DateTimeFormat("ru-RU", {
timeZone: TZ,
dateStyle: "short",
timeStyle: "short"
}).format(new Date(timestamp));
}

function parseDate(value) {
const match = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/.exec(
(value || "").trim()
);

if (!match) return null;

const [year, month, day, hour, minute] =
match.slice(1).map(Number);

if (
month < 1 || month > 12 ||
day < 1 || day > 31 ||
hour > 23 || minute > 59
) return null;

const desired = Date.UTC(
year, month - 1, day, hour, minute
);

let result = desired;

const formatter = new Intl.DateTimeFormat("en-GB", {
timeZone: TZ,
year: "numeric",
month: "2-digit",
day: "2-digit",
hour: "2-digit",
minute: "2-digit",
hourCycle: "h23"
});

for (let i = 0; i < 3; i++) {
const parts = {};
  for (const part of formatter.formatToParts(new Date(result))) {
  parts[part.type] = part.value;
}

result += desired - Date.UTC(
  Number(parts.year),
  Number(parts.month) - 1,
  Number(parts.day),
  Number(parts.hour),
  Number(parts.minute)
);
}

const check = {};

for (const part of formatter.formatToParts(new Date(result))) {
check[part.type] = part.value;
}

if (
Number(check.year) !== year ||
Number(check.month) !== month ||
Number(check.day) !== day ||
Number(check.hour) !== hour ||
Number(check.minute) !== minute
) return null;

return result > Date.now() ? result : null;
}

function channelKeyboard() {
const keyboard = new InlineKeyboard();

for (const channel of db.channels) {
keyboard.text(
channel.title.slice(0, 40),
"channel:" + channel.id
).row();
}

return keyboard;
}

bot.command("start", async (ctx) => {
if (!isAdmin(ctx)) return;
await showMenu(ctx);
});

bot.command("help", async (ctx) => {
if (!isAdmin(ctx)) return;

await ctx.reply(
"📚 Помощь\n\n" +
"/start — главное меню\n" +
"/addchannel @username — добавить канал\n" +
"/new — создать публикацию\n" +
"/cancel ID — отменить публикацию\n" +
"/channels — список каналов"
);
});

bot.command("channels", async (ctx) => {
if (!isAdmin(ctx)) return;

if (!db.channels.length) {
return ctx.reply("Каналов пока нет.");
}

await ctx.reply(
"📢 Твои каналы:\n\n" +
db.channels.map((c, i) =>
`${i + 1}. ${c.title}`
).join("\n")
);
});

bot.command("addchannel", async (ctx) => {
if (!isAdmin(ctx)) return;

const username = ctx.match.trim();

if (!username) {
return ctx.reply(
"Напиши:\n/addchannel @имя_канала"
);
}

try {
const channel = await bot.api.getChat(username);
const me = await bot.api.getMe();
  const member = await bot.api.getChatMember(
  channel.id,
  me.id
);

if (
  member.status !== "administrator" &&
  member.status !== "creator"
) {
  return ctx.reply(
    "❌ Сначала сделай бота администратором канала."
  );
}

if (
  member.status === "administrator" &&
  !member.can_post_messages
) {
  return ctx.reply(
    "❌ Дай боту право публиковать сообщения."
  );
}

if (db.channels.some(c => c.id === channel.id)) {
  return ctx.reply("Этот канал уже добавлен.");
}

db.channels.push({
  id: channel.id,
  title: channel.title || username
});

saveDatabase();

await ctx.reply(
  "✅ Канал успешно добавлен!\n\n" +
  "📢 " + (channel.title || username)
);
} catch (error) {
console.error(error);
  await ctx.reply(
  "Не удалось добавить канал.\n" +
  "Проверь имя канала и права бота.\n\n" +
  "Ошибка: " + error.message
);
}
});

bot.command("new", async (ctx) => {
if (!isAdmin(ctx)) return;

if (!db.channels.length) {
return ctx.reply(
"Сначала добавь канал командой:\n" +
"/addchannel @имя_канала"
);
}

await ctx.reply(
"📢 Выбери канал для публикации:",
{ reply_markup: channelKeyboard() }
);
});

bot.hears("📝 Создать пост", async (ctx) => {
if (!isAdmin(ctx)) return;

if (!db.channels.length) {
return ctx.reply(
"Сначала добавь канал через кнопку «Добавить канал»."
);
}

await ctx.reply(
"📢 Выбери канал:",
{ reply_markup: channelKeyboard() }
);
});

bot.callbackQuery(/^channel:(-?\d+)$/, async (ctx) => {
if (!isAdmin(ctx)) return;

const channelId = Number(ctx.match[1]);
const channel = db.channels.find(c => c.id === channelId);

if (!channel) {
return ctx.answerCallbackQuery({
text: "Канал не найден"
});
}

states.set(ctx.from.id, {
stage: "content",
channelId
});

await ctx.answerCallbackQuery();

await ctx.reply(
"✅ Выбран канал: " + channel.title +
"\n\nТеперь отправь мне текст, фотографию или видео для публикации."
);
});

bot.hears("➕ Добавить канал", async (ctx) => {
if (!isAdmin(ctx)) return;

await ctx.reply(
"Чтобы добавить канал:\n\n" +
"1. Добавь бота администратором канала.\n" +
"2. Дай право публикации сообщений.\n" +
"3. Напиши команду:\n\n" +
"/addchannel @имя_канала"
);
});

bot.hears("📢 Мои каналы", async (ctx) => {
if (!isAdmin(ctx)) return;

if (!db.channels.length) {
return ctx.reply("📭 Каналов пока нет.");
}

await ctx.reply(
"📢 Мои каналы:\n\n" +
db.channels.map((c, i) =>
`${i + 1}. ${c.title}`
).join("\n")
);
});

bot.hears("📅 Расписание", async (ctx) => {
if (!isAdmin(ctx)) return;

const posts = db.posts
.filter(p => p.status === "scheduled")
.sort((a, b) => a.timestamp - b.timestamp);

if (!posts.length) {
return ctx.reply("📭 Запланированных постов нет.");
}

const lines = posts.map(p =>
  `№${p.id}\n📢 ${p.channelTitle}\n📅 ${dateText(p.timestamp)}`
);


await ctx.reply(
"📅 ТВОЁ РАСПИСАНИЕ\n\n" +
lines.join("\n\n")
);
});

bot.command("cancel", async (ctx) => {
if (!isAdmin(ctx)) return;

const id = Number(ctx.match.trim());

if (!Number.isInteger(id) || id <= 0) {
return ctx.reply("Напиши: /cancel НОМЕР");
}

const post = db.posts.find(
p => p.id === id && p.status === "scheduled"
);

if (!post) {
return ctx.reply("Пост не найден или уже опубликован.");
}

post.status = "cancelled";
saveDatabase();

await ctx.reply(
"🗑 Публикация №" + id + " отменена."
);
});

bot.hears("❌ Отменить пост", async (ctx) => {
if (!isAdmin(ctx)) return;

await ctx.reply(
"Чтобы отменить публикацию, напиши:\n\n" +
"/cancel НОМЕР\n\n" +
"Номер можно посмотреть в расписании."
);
});

bot.hears("ℹ️ Помощь", async (ctx) => {
if (!isAdmin(ctx)) return;

await ctx.reply(
"🤖 МОЙ ПОСТИНГ\n\n" +
"1. Добавь канал.\n" +
"2. Нажми «Создать пост».\n" +
"3. Выбери канал.\n" +
"4. Отправь текст, фото или видео.\n" +
"5. Укажи дату и время.\n\n" +
"Формат даты:\n2027-01-05 18:30\n\n" +
"Время — Берлин."
);
});

bot.on("message", async (ctx) => {
if (!isAdmin(ctx)) return;

const state = states.get(ctx.from.id);

if (!state) return;

if (state.stage === "content") {
const message = ctx.message;
  if (
  !message.text &&
  !message.photo &&
  !message.video &&
  !message.document
) {
  return ctx.reply(
    "Отправь текст, фотографию или видео."
  );
}

state.chatId = ctx.chat.id;
state.messageId = message.message_id;
state.stage = "date";

await ctx.reply(
  "📅 Когда опубликовать пост?\n\n" +
  "Введи дату и время в формате:\n\n" +
  "2027-01-05 18:30\n\n" +
  "Часовой пояс: Берлин."
);

return;
}

if (state.stage === "date") {
if (!ctx.message.text) {
return ctx.reply(
"Введи дату и время обычным текстом."
);
}
  const timestamp = parseDate(ctx.message.text);

if (!timestamp) {
  return ctx.reply(
    "❌ Неверная дата или время.\n\n" +
    "Пример: 2027-01-05 18:30\n" +
    "Укажи будущую дату."
  );
}

const channel = db.channels.find(
  c => c.id === state.channelId
);

if (!channel) {
  states.delete(ctx.from.id);
  return ctx.reply("Канал больше не найден. Начни заново.");
}

const post = {
  id: db.nextId++,
  channelId: state.channelId,
  channelTitle: channel.title,
  chatId: state.chatId,
  messageId: state.messageId,
  timestamp,
  status: "scheduled",
  attempts: 0
};

db.posts.push(post);
saveDatabase();

states.delete(ctx.from.id);

await ctx.reply(
  "✅ ПОСТ ЗАПЛАНИРОВАН!\n\n" +
  "🆔 Номер: " + post.id + "\n" +
  "📢 Канал: " + channel.title + "\n" +
  "📅 Дата: " + dateText(timestamp) + "\n\n" +
  "Публикация выйдет автоматически, пока бот работает."
);

return;
}
});

async function publishDue() {
if (publishing) return;

publishing = true;

try {
const duePosts = db.posts.filter(
p =>
p.status === "scheduled" &&
p.timestamp <= Date.now()
);
  for (const post of duePosts) {
  try {
    await bot.api.copyMessage(
      post.channelId,
      post.chatId,
      post.messageId
    );

    post.status = "published";
    post.publishedAt = Date.now();
    post.lastError = null;

    saveDatabase();

    console.log("Опубликован пост №" + post.id);

  } catch (error) {
    post.attempts = (post.attempts || 0) + 1;
    post.lastError = error.message;

    console.error(
      "Ошибка публикации №" + post.id,
      error.message
    );

    if (post.attempts >= 10) {
      post.status = "failed";
      console.error(
        "Пост №" + post.id + " остановлен после 10 ошибок."
      );
    }

    saveDatabase();
  }
}
} finally {
publishing = false;
}
}

setInterval(publishDue, 15000);

bot.catch((error) => {
console.error("Ошибка бота:", error.message);
});

bot.start({
onStart: (info) => {
console.log("Бот успешно запущен!");
console.log("Username: @" + info.username);
console.log("Admin ID: " + ADMIN_ID);
console.log("Каналов: " + db.channels.length);
console.log("Постов: " + db.posts.length);
}
});
