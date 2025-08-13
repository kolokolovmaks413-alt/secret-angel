// Тайный ангел — PWA без сервера.
// Все вычисления происходят в браузере организатора.

// Утилиты
const $ = (sel) => document.querySelector(sel);
const el = (tag, attrs = {}, ...children) => {
  const n = document.createElement(tag);
  Object.entries(attrs).forEach(([k, v]) => {
    if (k === "class") n.className = v;
    else if (k.startsWith("on") && typeof v === "function") n.addEventListener(k.slice(2), v);
    else n.setAttribute(k, v);
  });
  children.forEach(c => n.append(c));
  return n;
};

const saveLocal = (key, data) => localStorage.setItem(key, JSON.stringify(data));
const loadLocal = (key, def = null) => {
  try { return JSON.parse(localStorage.getItem(key)) ?? def; } catch { return def; }
};

// Парсинг ввода
function parseNames(text) {
  const set = new Set();
  text.split(/\r?\n/).map(s => s.trim()).filter(Boolean).forEach(n => set.add(n));
  return Array.from(set);
}

function parseBans(text) {
  const bans = new Set();
  text.split(/\r?\n/).forEach(line => {
    const m = line.trim().match(/^(.+?)\s*->\s*(.+)$/);
    if (m) bans.add(`${m[1].trim()}->${m[2].trim()}`);
  });
  return bans;
}

// Алгоритм распределения с учётом запретов
function drawAssignments(names, bans) {
  // быстрая проверка: минимум 3, и хотя бы один вариант каждому
  if (names.length < 3) throw new Error("Нужно минимум 3 участника.");
  // добавим запрет самому себе
  names.forEach(n => bans.add(`${n}->${n}`));

  // Сначала пробуем быстрый метод: тасуем список получателей до совпадения
  const MAX_TRIES = 5000;
  for (let attempt = 0; attempt < MAX_TRIES; attempt++) {
    const recv = [...names];
    // Фишер-Йетс
    for (let i = recv.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [recv[i], recv[j]] = [recv[j], recv[i]];
    }
    // Проверим запреты
    let ok = true;
    for (let i = 0; i < names.length; i++) {
      if (bans.has(`${names[i]}->${recv[i]}`)) { ok = false; break; }
    }
    if (ok) {
      const res = {};
      for (let i = 0; i < names.length; i++) res[names[i]] = recv[i];
      return res;
    }
  }

  // Если не повезло — используем поиск в глубину (backtracking)
  const res = {};
  const used = new Set();
  function bt(i) {
    if (i === names.length) return true;
    const giver = names[i];
    // порядок кандидатов случайный
    const shuffled = [...names].sort(() => Math.random() - 0.5);
    for (const r of shuffled) {
      if (used.has(r)) continue;
      if (bans.has(`${giver}->${r}`)) continue;
      res[giver] = r;
      used.add(r);
      if (bt(i + 1)) return true;
      used.delete(r);
    }
    return false;
  }
  if (!bt(0)) throw new Error("Не удалось распределить с заданными ограничениями. Проверьте запреты.");
  return res;
}

// Генерация ссылок с безопасным (для обычного использования) кодированием
function makeLinks(assignments) {
  // кодируем только свою пару, чтобы ссылка раскрывала одного получателя
  const origin = location.origin + location.pathname;
  const rows = [];
  for (const [giver, recv] of Object.entries(assignments)) {
    const payload = btoa(unescape(encodeURIComponent(JSON.stringify({giver, recv}))));
    const url = `${origin}#open=${payload}`;
    rows.push({ giver, url });
  }
  return rows;
}

// Показ индивидуального результата из ссылки
function tryOpenFromHash() {
  const m = location.hash.match(/open=([^&]+)/);
  if (!m) return;
  try {
    const obj = JSON.parse(decodeURIComponent(escape(atob(m[1]))));
    document.body.innerHTML = `
      <div class="container">
        <div class="card">
          <h1>🎁 Тайный ангел — личный результат</h1>
          <div class="result">
            <div class="badge">Вы: ${obj.giver}</div>
            <h2 style="margin-top:10px">Ваш получатель: <span style="color:#22c55e">${obj.recv}</span></h2>
            <p class="small">Не показывайте эту страницу другим. Ссылку лучше удалить после просмотра.</p>
            <button onclick="history.replaceState(null,'',location.pathname);location.reload()">Вернуться на главную</button>
          </div>
        </div>
      </div>
    `;
  } catch {}
}
tryOpenFromHash();

// Основная логика UI
window.addEventListener("load", () => {
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("service-worker.js").catch(()=>{});
  }

  // восстановим сохранённые поля
  const saved = loadLocal("sa_state", {});
  if (saved.names) $("#names").value = saved.names;
  if (saved.bans) $("#bans").value = saved.bans;

  $("#drawBtn").addEventListener("click", () => {
    $("#error").classList.add("hidden");
    try {
      const names = parseNames($("#names").value);
      const bans = parseBans($("#bans").value);
      const assignments = drawAssignments(names, bans);

      // Сохранение по желанию
      if ($("#remember").checked) {
        saveLocal("sa_state", { names: $("#names").value, bans: $("#bans").value });
      } else {
        localStorage.removeItem("sa_state");
      }

      $("#afterDraw").classList.remove("hidden");

      // Режим выдачи "по одному"
      const reveal = $("#uniqueReveal").checked;
      $("#revealPanel").classList.toggle("hidden", !reveal);
      if (reveal) {
        const list = $("#revealList");
        list.innerHTML = "";
        Object.keys(assignments).forEach(name => {
          const btn = el("button", { class: "secondary", style: "min-width:160px" }, name);
          btn.addEventListener("click", () => {
            btn.replaceWith(el("div", { class: "result" },
              el("div", { class: "badge" }, `Для: ${name}`),
              el("h2", {}, `Получатель: ${assignments[name]}`)
            ));
          });
          list.append(btn);
        });
      }

      // Ссылки
      const make = $("#allowLinks").checked;
      $("#linksPanel").classList.toggle("hidden", !make);
      if (make) {
        const table = $("#linksTable");
        table.innerHTML = "";
        const links = makeLinks(assignments);
        links.forEach(({giver, url}) => {
          const row = el("tr", {}, 
            el("td", {}, giver),
            el("td", {}, el("input", { value: url, readonly: true }))
          );
          table.append(row);
        });
      }

      $("#retryBtn").onclick = () => $("#drawBtn").click();
      $("#resetBtn").onclick = () => location.reload();

    } catch (e) {
      const err = $("#error");
      err.textContent = "⚠️ " + e.message;
      err.classList.remove("hidden");
    }
  });
});
