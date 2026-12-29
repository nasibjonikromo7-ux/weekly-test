// The IT manager's page. The server checks the account on every request.
const ADMIN = API.replace(/api$/, "admin");

async function admin(action, data = {}) {
  const res = await fetch(ADMIN, {
    method: "POST",
    headers: {"Content-Type": "application/json"},
    body: JSON.stringify({action, initData: window.Telegram?.WebApp?.initData || "", ...data})
  });
  const out = await res.json();
  if (!res.ok) throw new Error(out.error || "Connection problem.");
  return out;
}

const ask = text => new Promise(done => {
  const tg = window.Telegram?.WebApp;
  if (tg?.isVersionAtLeast?.("6.2")) tg.showConfirm(text, done);
  else done(window.confirm(text));
});

function select(options, value, parent = app) {
  const el = add("select", "", "", parent);
  options.forEach(([v, label]) => { const o = add("option", label, "", el); o.value = v; });
  el.value = value;
  return el;
}
const levelList = () => LEVELS.map(l => [l, l]);
const weekList = () => [1, 2, 3, 4, 5, 6, 7, 8].map(w => [String(w), "Week " + w]);

// A new admin screen. Returns a check that the user is still on it.
function page(title, back = manage) {
  screen(title);
  tab("tabAdmin");
  if (back) button("← Back", back, "back");
  const mine = view;
  return () => mine === view;
}
function fail(e) {
  add("p", e.message === "Failed to fetch" ? "No connection. Check your internet." : e.message, "error");
}
// Runs a change once, then shows the screen given.
function act(btn, work, then) {
  return async () => {
    btn.disabled = true;
    const mine = view;
    try { await work(); if (mine === view) then(); }
    catch (e) { btn.disabled = false; if (mine === view) fail(e); }
  };
}

function manage() {
  page("🛠 Manage", null);
  button("👥 Students", () => students("A1+"));
  button("📊 Results", () => results("A1+", "1"));
  button("📝 Questions", () => questions("A1+", "1"));
  button("✍️ Check answers", checks);
  button("⚙️ Settings", options);
}

async function students(chosen) {
  const here = page("👥 Students");
  const levels = select(levelList(), chosen);
  levels.onchange = () => students(levels.value);
  button("➕ Add a student", () => student({full_name: ""}, chosen), "main");
  const find = add("input");
  find.placeholder = "Search by name";
  const box = add("div");
  let all;
  try { all = (await admin("students", {level: chosen})).students; } catch (e) { if (here()) fail(e); return; }
  if (!here()) return;
  const paint = () => {
    box.textContent = "";
    const t = find.value.trim().toLowerCase();
    const shown = all.filter(s => s.full_name.toLowerCase().includes(t));
    add("p", shown.length + " students", "", box);
    shown.forEach(s => button(s.full_name, () => student(s, chosen), "row", box));
  };
  find.oninput = paint;
  paint();
}

function student(s, from) {
  page(s.id ? "Edit student" : "New student", () => students(from));
  const input = add("input");
  input.placeholder = "Full name";
  input.value = s.full_name;
  input.maxLength = 80;
  const levels = select(levelList(), from);
  const save = button("Save", null, "main");
  save.onclick = act(save,
    () => admin(s.id ? "edit" : "add", {id: s.id, name: input.value, level: levels.value}),
    () => students(levels.value));
  if (!s.id) return;
  const remove = button("🗑 Remove student", null, "danger");
  remove.onclick = async () => {
    if (await ask("Remove " + s.full_name + " from the student list?")) {
      act(remove, () => admin("remove", {id: s.id}), () => students(from))();
    }
  };
}

async function results(lv, wk) {
  const here = page("📊 Results");
  const levels = select(levelList(), lv);
  const weeks = select(weekList(), wk);
  levels.onchange = weeks.onchange = () => results(levels.value, weeks.value);
  let list;
  try { list = (await admin("results", {level: lv, week: Number(wk)})).results; } catch (e) { if (here()) fail(e); return; }
  if (!here()) return;
  add("p", list.length ? "Tap Reset to let someone take the test again." : "No attempts yet.");
  list.forEach(r => {
    const card = add("div", "", "card");
    add("strong", r.name + (r.guest ? " · guest" : "") + (r.mine ? " · you" : ""), "", card);
    add("small", r.running ? "Taking the test now" : r.score + " / " + r.total +
      (r.pending ? " · " + r.pending + " to check" : "") + (r.left ? " · ⚠️ left the app " + r.left + "×" : ""), "", card);
    const contact = [r.phone, r.guest && r.username ? "@" + r.username : ""].filter(Boolean).join(" · ");
    if (contact) add("small", contact, "", card);
    button("👁 See answers", () => answersOf(r, lv, wk), "small", card);
    const reset = button("Reset", null, "small", card);
    reset.onclick = async () => {
      if (await ask("Delete this attempt by " + r.name + "? This cannot be undone.")) {
        act(reset, () => admin("reset", {id: r.id}), () => results(lv, wk))();
      }
    };
  });
}

async function answersOf(r, lv, wk) {
  const here = page("👁 Answers", () => results(lv, wk));
  add("p", r.name + " · " + lv + " · Week " + wk);
  let out;
  try { out = await admin("detail", {id: r.id}); } catch (e) { if (here()) fail(e); return; }
  if (!here()) return;
  add("p", out.score + " / " + out.total, "who");
  out.items.forEach((m, n) => {
    const card = add("div", "", "card");
    add("small", (n + 1) + ". " + (m.instruction || ""), "", card);
    add("strong", m.question, "", card);
    const icon = {right: "✅ ", wrong: "❌ ", pending: "⏳ "}[m.state];
    add("small", icon + (m.given || "no answer"), "", card);
    if (m.state !== "right") add("small", "Key: " + m.correct, "", card);
  });
}

function area(label, value, rows) {
  add("p", label);
  const el = add("textarea");
  el.rows = rows;
  el.value = value;
  el.spellcheck = false;
  return el;
}
const lines = el => el.value.split("\n").map(x => x.trim()).filter(Boolean);

async function questions(lv, wk) {
  const here = page("📝 Questions");
  const levels = select(levelList(), lv);
  const weeks = select(weekList(), wk);
  levels.onchange = weeks.onchange = () => questions(levels.value, weeks.value);
  let out;
  try { out = await admin("questions", {level: lv, week: Number(wk)}); } catch (e) { if (here()) fail(e); return; }
  if (!here()) return;
  button("📋 Paste a whole test", () => paste(lv, wk, out), "main");
  button("➕ Add one question", () => edit({part: "grammar", answers: []}, lv, wk, out));
  add("p", out.questions.length + " questions · " + out.questions.reduce((n, q) => n + q.points, 0) + " points");
  if (out.attempts) add("p", "⚠️ Attempts on this test: " + out.attempts + ". Changes affect those scores.", "error");
  out.questions.forEach((q, n) => button((n + 1) + ". " + q.question, () => edit(q, lv, wk, out), "row"));
}

function edit(q, lv, wk, out) {
  page(q.id ? "Edit question" : "New question", () => questions(lv, wk));
  if (out.attempts) add("p", "⚠️ Some people already took this test.", "error");
  const part = select([["grammar", "Grammar"], ["vocab", "Vocabulary"], ["translation", "Translation"]], q.part);
  const instruction = area("Instruction", q.instruction || "", 2);
  const text = area("Question (for translation: Uzbek)", q.question || "", 2);
  const ru = area("Russian (translation only, optional)", q.question_ru || "", 2);
  const options = area("Choices, one per line (leave empty for a typed answer)", (q.options || []).join("\n"), 4);
  const answers = area("Correct answer (typed: one accepted answer per line)", q.answers.join("\n"), 3);
  add("p", "Points");
  const points = add("input");
  points.type = "number";
  points.min = 1;
  points.max = 10;
  points.value = q.points || "";
  points.placeholder = "1, translation 2";
  const save = button("Save", null, "main");
  save.onclick = act(save, () => admin("saveq", {id: q.id, level: lv, week: Number(wk), question: {
    part: part.value, instruction: instruction.value, question: text.value, question_ru: ru.value,
    options: lines(options), answers: lines(answers), points: Number(points.value)}}),
    () => questions(lv, wk));
  if (!q.id) return;
  const remove = button("🗑 Delete question", null, "danger");
  remove.onclick = async () => {
    if (await ask("Delete this question? This cannot be undone.")) {
      act(remove, () => admin("delq", {id: q.id}), () => questions(lv, wk))();
    }
  };
}

const EXAMPLE = `[grammar] Choose the correct answer.
She ___ to school. = *goes | go | going
[grammar] Write the correct form of the verb.
I ___ (see) him now. = can see
[translation] Translate into English.
Men kitob o‘qiyapman. // Я читаю книгу. = I am reading a book; I'm reading a book`;

function paste(lv, wk, out) {
  page("📋 Paste a test", () => questions(lv, wk));
  add("p", lv + " · Week " + wk);
  add("p", "One question per line, with = before the answer. Put * before the correct choice.");
  add("pre", EXAMPLE);
  const box = area("Your test", "", 12);
  const how = out.questions.length
    ? select([["replace", "Replace the " + out.questions.length + " questions there now"], ["add", "Add to them"]], "replace")
    : null;
  const save = button("Save test", null, "main");
  save.onclick = async () => {
    const replace = how?.value === "replace";
    if (replace && !await ask("Replace all " + out.questions.length + " questions?" +
      (out.attempts ? " Attempts on this test: " + out.attempts + ". Their scores will be lost." : ""))) return;
    act(save, () => admin("paste", {level: lv, week: Number(wk), text: box.value, replace}), () => questions(lv, wk))();
  };
}

async function checks() {
  const here = page("✍️ Check answers");
  let out;
  try { out = await admin("checks"); } catch (e) { if (here()) fail(e); return; }
  if (!here()) return;
  add("p", out.total ? (out.total === 1 ? "1 answer" : out.total + " answers") + " waiting" : "✅ Nothing left to check.");
  out.items.forEach(m => {
    const card = add("div", "", "card");
    add("small", m.level + " · Week " + m.week, "", card);
    add("strong", m.question, "", card);
    add("small", "Key: " + m.key, "", card);
    add("p", "Student: " + m.answer, "", card);
    const row = add("div", "", "grid", card);
    [["✅ Correct", true], ["❌ Wrong", false]].forEach(([label, correct]) => {
      const b = button(label, null, "small", row);
      b.onclick = act(b, () => admin("mark", {id: m.id, correct}), checks);
    });
  });
}

async function options() {
  const here = page("⚙️ Settings");
  let cfg;
  try { cfg = await admin("settings"); } catch (e) { if (here()) fail(e); return; }
  if (!here()) return;
  add("p", "First test day (Week 1)");
  const first = add("input");
  first.type = "date";
  first.value = cfg.first;
  add("p", "Minutes for one test");
  const time = add("input");
  time.type = "number";
  time.min = 5;
  time.max = 180;
  time.value = cfg.minutes;
  add("p", "Open for everyone before its day");
  const open = select([["0", "No week"], ...weekList()], String(cfg.preview));
  add("p", "Reminder on each test day, about 09:00");
  const remind = select([["on", "On"], ["off", "Off"]], cfg.reminder ? "on" : "off");
  const try_ = button("📨 Send me the reminder now", null, "small");
  try_.onclick = act(try_, () => admin("remindme"), () => { try_.disabled = false; note.textContent = "Sent ✅ Check the bot chat."; });
  const note = add("p");
  const save = button("Save", null, "main");
  save.onclick = async () => {
    if (first.value !== cfg.first && !await ask("Change the test dates? All eight weeks will move.")) return;
    act(save, () => admin("save", {first: first.value, minutes: Number(time.value), preview: Number(open.value), reminder: remind.value === "on"}),
      () => { cfg.first = first.value; save.disabled = false; note.textContent = "Saved ✅"; })();
  };
  const clear = button("🧹 Delete all trial results", null, "danger");
  clear.onclick = async () => {
    if (!await ask("Delete every attempt made before the first test day? This cannot be undone.")) return;
    let out;
    act(clear, async () => { out = await admin("clear"); },
      () => { clear.disabled = false; note.textContent = out.removed + " attempts deleted."; })();
  };
}

// The tab appears only for the IT manager's account.
admin("me").then(() => {
  const b = button("🛠 Manage", manage, "", document.querySelector("nav"));
  b.id = "tabAdmin";
}).catch(() => {});
