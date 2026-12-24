(() => {
  const STORAGE_KEY = "benyuezhang.personal.v1";
  const CURRENCIES = ["CNY", "USD", "EUR", "HKD", "JPY", "GBP"];
  const INCOME_CATS = ["工资", "副业", "其他收入"];
  const EXPENSE_CATS = ["餐饮", "交通", "住房", "日用", "娱乐", "学习", "其他支出"];
  const DEFAULT_RATES = { CNY: 1, USD: 7.2, EUR: 7.85, HKD: 0.92, JPY: 0.048, GBP: 9.15 };

  const $ = (id) => document.getElementById(id);
  const monthInput = $("monthInput");
  const banner = $("banner");

  let state = loadOrSeed();
  let view = "month";
  let recordKind = "expense";
  let categoryFocus = "";
  let importDraft = null;
  let ledgerFilter = {
    kind: "all",
    category: "all",
    currency: "all",
    q: "",
  };

  function uid() {
    return "e" + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
  }

  function todayISO() {
    const d = new Date();
    const z = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
  }

  function currentMonth() {
    return todayISO().slice(0, 7);
  }

  function escapeHtml(s) {
    return String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function money(n, currency) {
    const num = Number(n) || 0;
    const digits = currency === "JPY" ? 0 : 2;
    return `${currency} ${num.toFixed(digits)}`;
  }

  function cny(n) {
    return `¥${(Number(n) || 0).toFixed(2)}`;
  }

  function rateOf(currency, rates) {
    if (currency === "CNY") return 1;
    const r = Number((rates || state.rates)[currency]);
    return Number.isFinite(r) && r > 0 ? r : DEFAULT_RATES[currency] || 1;
  }

  function toCny(amount, currency, rates) {
    return (Number(amount) || 0) * rateOf(currency, rates);
  }

  function seedEntries() {
    const m = currentMonth();
    const day = (d) => `${m}-${String(d).padStart(2, "0")}`;
    const mk = (partial) => ({
      id: uid(),
      source: "sample",
      importKey: "",
      counterparty: "",
      advanceId: "",
      repaid: false,
      ...partial,
      rate: rateOf(partial.currency, DEFAULT_RATES),
    });
    return [
      mk({ date: day(1), kind: "income", amount: 12000, currency: "CNY", category: "工资", note: "十二月工资" }),
      mk({ date: day(5), kind: "income", amount: 800, currency: "CNY", category: "副业", note: "翻译稿费" }),
      mk({ date: day(20), kind: "income", amount: 120, currency: "USD", category: "副业", note: "英文润色" }),
      mk({ date: day(1), kind: "expense", amount: 3500, currency: "CNY", category: "住房", note: "房租" }),
      mk({ date: day(3), kind: "expense", amount: 46, currency: "CNY", category: "餐饮", note: "午饭" }),
      mk({ date: day(3), kind: "expense", amount: 6, currency: "CNY", category: "交通", note: "地铁" }),
      mk({ date: day(8), kind: "expense", amount: 89, currency: "CNY", category: "日用", note: "超市" }),
      mk({ date: day(10), kind: "expense", amount: 18.5, currency: "USD", category: "餐饮", note: "机场咖啡" }),
      mk({ date: day(12), kind: "expense", amount: 128, currency: "CNY", category: "学习", note: "课程" }),
      mk({ date: day(14), kind: "expense", amount: 9.8, currency: "EUR", category: "交通", note: "当地地铁" }),
      mk({ date: day(15), kind: "expense", amount: 68, currency: "CNY", category: "娱乐", note: "电影" }),
      mk({
        date: day(16),
        kind: "advance",
        amount: 86,
        currency: "USD",
        category: "垫付",
        note: "代订酒店，等对方还",
        counterparty: "同事小周",
        repaid: false,
      }),
      mk({ date: day(18), kind: "expense", amount: 32, currency: "CNY", category: "餐饮", note: "晚饭" }),
    ];
  }

  function freshState() {
    return {
      baseCurrency: "CNY",
      rates: { ...DEFAULT_RATES },
      entries: seedEntries(),
    };
  }

  function loadOrSeed() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return freshState();
      const parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.entries)) return freshState();
      parsed.rates = { ...DEFAULT_RATES, ...(parsed.rates || {}) };
      parsed.baseCurrency = "CNY";
      return parsed;
    } catch {
      return freshState();
    }
  }

  function save() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  function showBanner(text) {
    if (!text) {
      banner.classList.add("hidden");
      banner.textContent = "";
      return;
    }
    banner.textContent = text;
    banner.classList.remove("hidden");
  }

  function monthEntries() {
    const m = monthInput.value || currentMonth();
    return state.entries.filter((e) => (e.date || "").startsWith(m));
  }

  function openAdvances() {
    return state.entries.filter((e) => e.kind === "advance" && !e.repaid);
  }

  function summarize(entries) {
    let income = 0;
    let expense = 0;
    for (const e of entries) {
      const v = toCny(e.amount, e.currency, state.rates);
      if (e.kind === "income") income += v;
      if (e.kind === "expense") expense += v;
    }
    const outstanding = openAdvances().reduce((s, e) => s + toCny(e.amount, e.currency, state.rates), 0);
    return { income, expense, balance: income - expense, outstanding };
  }

  function catsFor(kind) {
    if (kind === "income") return INCOME_CATS;
    if (kind === "expense") return EXPENSE_CATS;
    return ["垫付"];
  }

  function mapAlipayCategory(cat, io) {
    const t = `${cat || ""}`;
    if (io === "income") {
      if (/工资|薪/.test(t)) return "工资";
      if (/兼职|稿|副业|转入/.test(t)) return "副业";
      return "其他收入";
    }
    if (/餐|食|咖啡|外卖/.test(t)) return "餐饮";
    if (/交通|出行|地铁|打车|火车|机票/.test(t)) return "交通";
    if (/住房|房租|物业/.test(t)) return "住房";
    if (/日用|百货|超市|购物/.test(t)) return "日用";
    if (/娱乐|休闲|电影|游戏/.test(t)) return "娱乐";
    if (/教育|培训|学习|书/.test(t)) return "学习";
    return "其他支出";
  }

  function parseCsv(text) {
    const rows = [];
    let row = [];
    let cur = "";
    let inQuotes = false;
    const src = text.replace(/^\uFEFF/, "");
    for (let i = 0; i < src.length; i++) {
      const ch = src[i];
      if (inQuotes) {
        if (ch === '"') {
          if (src[i + 1] === '"') {
            cur += '"';
            i++;
          } else {
            inQuotes = false;
          }
        } else {
          cur += ch;
        }
      } else if (ch === '"') {
        inQuotes = true;
      } else if (ch === ",") {
        row.push(cur.trim());
        cur = "";
      } else if (ch === "\n") {
        row.push(cur.trim());
        rows.push(row);
        row = [];
        cur = "";
      } else if (ch !== "\r") {
        cur += ch;
      }
    }
    if (cur.length || row.length) {
      row.push(cur.trim());
      rows.push(row);
    }
    return rows.filter((r) => r.some((c) => c));
  }

  function decodeBillBytes(buf) {
    const utf8 = new TextDecoder("utf-8", { fatal: false }).decode(buf);
    if (/交易时间|交易创建时间/.test(utf8) && /收\/支|金额/.test(utf8)) return utf8;
    try {
      const gbk = new TextDecoder("gbk").decode(buf);
      if (/交易时间|交易创建时间/.test(gbk)) return gbk;
    } catch {
      /* ignore */
    }
    return utf8;
  }

  function findHeaderIndex(rows) {
    return rows.findIndex((r) => {
      const line = r.join(",");
      return (/交易时间/.test(line) || /交易创建时间/.test(line)) && /金额/.test(line);
    });
  }

  function col(header, names) {
    for (const name of names) {
      const i = header.findIndex((h) => h.replace(/\s/g, "") === name);
      if (i >= 0) return i;
    }
    for (const name of names) {
      const i = header.findIndex((h) => h.includes(name));
      if (i >= 0) return i;
    }
    return -1;
  }

  function parseAlipay(text) {
    const rows = parseCsv(text);
    const hi = findHeaderIndex(rows);
    if (hi < 0) {
      throw new Error("没认出支付宝账单。请确认是支付宝导出的 CSV，里面要有「交易时间」和「金额」。");
    }
    const header = rows[hi].map((h) => h.replace(/\s/g, ""));
    const iTime = col(header, ["交易时间", "交易创建时间"]);
    const iCat = col(header, ["交易分类", "类型"]);
    const iPeer = col(header, ["交易对方"]);
    const iGoods = col(header, ["商品说明", "商品名称"]);
    const iIo = col(header, ["收/支"]);
    const iAmt = col(header, ["金额（元）", "金额"]);
    const iStatus = col(header, ["交易状态"]);
    const iOrder = col(header, ["交易订单号", "交易号"]);
    const iNote = col(header, ["备注"]);
    if (iTime < 0 || iIo < 0 || iAmt < 0) {
      throw new Error("表头不完整：需要「交易时间」「收/支」「金额」。");
    }

    const existing = new Set(state.entries.map((e) => e.importKey).filter(Boolean));
    const ready = [];
    const skipped = [];

    for (const r of rows.slice(hi + 1)) {
      const time = (r[iTime] || "").trim();
      if (!time || /支付宝|特别提示|导出信息/.test(time)) continue;
      const ioRaw = (r[iIo] || "").trim();
      const status = iStatus >= 0 ? (r[iStatus] || "").trim() : "";
      const amount = Number(String(r[iAmt] || "").replace(/[^\d.-]/g, ""));
      const order = iOrder >= 0 ? (r[iOrder] || "").replace(/\s/g, "") : "";
      const peer = iPeer >= 0 ? r[iPeer] || "" : "";
      const goods = iGoods >= 0 ? r[iGoods] || "" : "";
      const cat = iCat >= 0 ? r[iCat] || "" : "";
      const note = [peer, goods, iNote >= 0 ? r[iNote] : ""].filter(Boolean).join(" · ");
      const date = time.slice(0, 10);
      const importKey = order ? `alipay:${order}` : `alipay:${time}|${amount}|${peer}|${goods}`;

      if (!amount || amount < 0) {
        skipped.push({ reason: "金额无效", note, date });
        continue;
      }
      if (status && !/成功|完成/.test(status) && /关闭|失败|等待/.test(status)) {
        skipped.push({ reason: `状态是「${status}」`, note, date });
        continue;
      }
      if (/不计/.test(ioRaw)) {
        skipped.push({ reason: "不计收支（充值、提现或内部转账）", note, date });
        continue;
      }
      let kind = "";
      if (/收入|收/.test(ioRaw) && !/支/.test(ioRaw)) kind = "income";
      else if (/支出|支/.test(ioRaw)) kind = "expense";
      else {
        skipped.push({ reason: `收/支是「${ioRaw || "空"}」`, note, date });
        continue;
      }
      if (existing.has(importKey) || ready.some((x) => x.importKey === importKey)) {
        skipped.push({ reason: "已经导入过", note, date });
        continue;
      }
      ready.push({
        id: uid(),
        date,
        kind,
        amount,
        currency: "CNY",
        category: mapAlipayCategory(cat + goods, kind),
        note,
        counterparty: "",
        source: "alipay",
        importKey,
        rate: 1,
        advanceId: "",
        repaid: false,
      });
    }
    return { ready, skipped };
  }

  function setView(next) {
    view = next;
    document.querySelectorAll(".nav button").forEach((b) => {
      b.classList.toggle("active", b.dataset.view === next);
    });
    document.querySelectorAll(".view").forEach((el) => el.classList.add("hidden"));
    $(`view-${next}`).classList.remove("hidden");
    render();
  }

  function renderMonth() {
    const entries = monthEntries();
    const s = summarize(entries);
    const fx = entries.filter((e) => e.currency !== "CNY");
    const today = todayISO();
    const recordedToday = state.entries.some((e) => e.date === today);
    const remind = recordedToday ? "" : "今天还没记一笔。有空补上，月底更好对账。";
    $("view-month").innerHTML = `
      ${remind ? `<p class="muted">${escapeHtml(remind)}</p>` : ""}
      <div class="grid-3">
        <article class="stat income"><div class="label">本月收入（换成人民币）</div><div class="value">${cny(s.income)}</div></article>
        <article class="stat expense"><div class="label">本月个人支出（换成人民币）</div><div class="value">${cny(s.expense)}</div></article>
        <article class="stat"><div class="label">本月结余</div><div class="value">${cny(s.balance)}</div></article>
      </div>
      <div class="split">
        <div class="panel">
          <h2>还没收回的垫付</h2>
          <p class="muted">垫付不算你自己花掉。未收回合计 <strong>${cny(s.outstanding)}</strong></p>
          ${
            openAdvances().length
              ? `<table><thead><tr><th>日期</th><th>给谁</th><th>原币</th><th>约合人民币</th></tr></thead><tbody>
                ${openAdvances()
                  .map(
                    (e) => `<tr>
                    <td>${escapeHtml(e.date)}</td>
                    <td>${escapeHtml(e.counterparty || "未写对方")}</td>
                    <td>${escapeHtml(money(e.amount, e.currency))}</td>
                    <td>${cny(toCny(e.amount, e.currency, state.rates))}</td>
                  </tr>`
                  )
                  .join("")}
              </tbody></table>`
              : `<p class="empty">现在没有未收回的垫付。</p>`
          }
        </div>
        <div class="panel">
          <h2>本月外币原样</h2>
          <p class="muted">汇总用人民币，下面保留原来的币种和金额。</p>
          ${
            fx.length
              ? `<ul>${fx
                  .map(
                    (e) =>
                      `<li>${escapeHtml(e.date)} · ${kindLabel(e.kind)} · ${escapeHtml(money(e.amount, e.currency))} · ${escapeHtml(e.note || e.category)}</li>`
                  )
                  .join("")}</ul>`
              : `<p class="empty">这个月还没有外币记录。</p>`
          }
        </div>
      </div>
    `;
  }

  function kindLabel(kind) {
    return { income: "收入", expense: "支出", advance: "垫付", repay: "收回垫付" }[kind] || kind;
  }

  function renderRecord() {
    const cats = catsFor(recordKind);
    $("view-record").innerHTML = `
      <div class="panel">
        <h2>记一笔</h2>
        <p class="muted">一笔只选一种货币。保存后可在流水里改。</p>
        <div class="kind-switch">
          <button type="button" data-kind="income" class="${recordKind === "income" ? "active" : ""}">收入</button>
          <button type="button" data-kind="expense" class="${recordKind === "expense" ? "active" : ""}">支出</button>
        </div>
        <form id="recordForm" class="stack" style="margin-top:14px">
          <div class="form-grid">
            <label>金额 <input name="amount" type="number" min="0.01" step="0.01" required /></label>
            <label>货币
              <select name="currency">${CURRENCIES.map((c) => `<option ${c === "CNY" ? "selected" : ""}>${c}</option>`).join("")}</select>
            </label>
            <label>分类
              <select name="category">${cats.map((c) => `<option>${c}</option>`).join("")}</select>
            </label>
            <label>日期 <input name="date" type="date" required value="${todayISO()}" /></label>
          </div>
          <label>备注 <input name="note" type="text" maxlength="80" placeholder="例如：地铁、稿费" /></label>
          <p class="muted" id="fxHint"></p>
          <button class="primary" type="submit">保存这一笔</button>
        </form>
      </div>
    `;
    const form = $("recordForm");
    const hint = () => {
      const amount = Number(form.amount.value) || 0;
      const currency = form.currency.value;
      $("fxHint").textContent =
        currency === "CNY" ? "人民币不用换算。" : `按当前汇率，大约 ${cny(toCny(amount, currency, state.rates))}。`;
    };
    form.amount.addEventListener("input", hint);
    form.currency.addEventListener("change", hint);
    hint();
    $("view-record").querySelectorAll(".kind-switch button").forEach((btn) => {
      btn.addEventListener("click", () => {
        recordKind = btn.dataset.kind;
        renderRecord();
      });
    });
    form.addEventListener("submit", (ev) => {
      ev.preventDefault();
      const amount = Number(form.amount.value);
      const currency = form.currency.value;
      if (!amount || amount <= 0) return;
      state.entries.push({
        id: uid(),
        date: form.date.value,
        kind: recordKind,
        amount,
        currency,
        category: form.category.value,
        note: form.note.value.trim(),
        counterparty: "",
        source: "manual",
        importKey: "",
        rate: rateOf(currency, state.rates),
        advanceId: "",
        repaid: false,
      });
      save();
      showBanner("已记下。可到「本月」或「流水」查看。");
      form.reset();
      form.date.value = todayISO();
      hint();
    });
  }

  function renderAdvance() {
    const opens = openAdvances();
    const closed = state.entries.filter((e) => e.kind === "advance" && e.repaid);
    $("view-advance").innerHTML = `
      <div class="split">
        <div class="panel">
          <h2>记一笔垫付</h2>
          <p class="muted">你先帮别人付钱。这不是你的个人开销，也不是商家账。</p>
          <form id="advanceForm" class="stack">
            <label>垫付给谁 <input name="counterparty" required maxlength="40" placeholder="例如：同事小周" /></label>
            <div class="form-grid">
              <label>金额 <input name="amount" type="number" min="0.01" step="0.01" required /></label>
              <label>货币
                <select name="currency">${CURRENCIES.map((c) => `<option>${c}</option>`).join("")}</select>
              </label>
            </div>
            <label>日期 <input name="date" type="date" required value="${todayISO()}" /></label>
            <label>备注 <input name="note" maxlength="80" placeholder="例如：代订酒店" /></label>
            <button class="primary" type="submit">记下垫付</button>
          </form>
        </div>
        <div class="panel">
          <h2>待收回</h2>
          ${
            opens.length
              ? opens
                  .map(
                    (e) => `<div class="row-card" style="padding:12px;margin-bottom:8px">
                    <div><strong>${escapeHtml(e.counterparty)}</strong> · ${escapeHtml(money(e.amount, e.currency))}</div>
                    <div class="muted">${escapeHtml(e.date)} · ${escapeHtml(e.note || "")} · 约 ${cny(toCny(e.amount, e.currency, state.rates))}</div>
                    <button type="button" class="primary repay-btn" data-id="${e.id}">对方已还我</button>
                  </div>`
                  )
                  .join("")
              : `<p class="empty">没有待收回的垫付。</p>`
          }
          <h2>已收回</h2>
          ${
            closed.length
              ? `<ul>${closed
                  .map((e) => `<li>${escapeHtml(e.date)} · ${escapeHtml(e.counterparty)} · ${escapeHtml(money(e.amount, e.currency))}</li>`)
                  .join("")}</ul>`
              : `<p class="muted">还没有收回记录。</p>`
          }
        </div>
      </div>
    `;
    $("advanceForm").addEventListener("submit", (ev) => {
      ev.preventDefault();
      const form = ev.target;
      const amount = Number(form.amount.value);
      if (!amount) return;
      const currency = form.currency.value;
      state.entries.push({
        id: uid(),
        date: form.date.value,
        kind: "advance",
        amount,
        currency,
        category: "垫付",
        note: form.note.value.trim(),
        counterparty: form.counterparty.value.trim(),
        source: "manual",
        importKey: "",
        rate: rateOf(currency, state.rates),
        advanceId: "",
        repaid: false,
      });
      save();
      showBanner("垫付已记下，会出现在待收回清单。");
      renderAdvance();
    });
    $("view-advance").querySelectorAll(".repay-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const adv = state.entries.find((e) => e.id === btn.dataset.id);
        if (!adv) return;
        adv.repaid = true;
        state.entries.push({
          id: uid(),
          date: todayISO(),
          kind: "repay",
          amount: adv.amount,
          currency: adv.currency,
          category: "垫付",
          note: `收回：${adv.note || ""}`.trim(),
          counterparty: adv.counterparty,
          source: "manual",
          importKey: "",
          rate: adv.rate,
          advanceId: adv.id,
          repaid: true,
        });
        save();
        showBanner("已标记收回。这笔不算收入。");
        renderAdvance();
      });
    });
  }

  function renderCategory() {
    const entries = monthEntries().filter((e) => e.kind === "income" || e.kind === "expense");
    const groups = {};
    for (const e of entries) {
      const key = `${e.kind}:${e.category}`;
      if (!groups[key]) groups[key] = { kind: e.kind, category: e.category, cny: 0, items: [] };
      groups[key].cny += toCny(e.amount, e.currency, state.rates);
      groups[key].items.push(e);
    }
    const list = Object.values(groups).sort((a, b) => b.cny - a.cny);
    const max = Math.max(...list.map((g) => g.cny), 1);
    const focus = categoryFocus && groups[categoryFocus] ? groups[categoryFocus] : null;
    $("view-category").innerHTML = `
      <div class="panel">
        <h2>本月分类（换成人民币）</h2>
        <p class="muted">垫付不进这里。点一类可看明细。</p>
        ${
          list.length
            ? list
                .map((g) => {
                  const key = `${g.kind}:${g.category}`;
                  return `<div class="cat-item" data-key="${escapeHtml(key)}">
                    <div>${g.kind === "income" ? "收入" : "支出"} · ${escapeHtml(g.category)}</div>
                    <div class="bar"><span style="width:${(g.cny / max) * 100}%;background:${g.kind === "income" ? "var(--jade)" : "var(--cinnabar)"}"></span></div>
                    <div>${cny(g.cny)}</div>
                  </div>`;
                })
                .join("")
            : `<p class="empty">这个月还没有收入或支出。</p>`
        }
      </div>
      ${
        focus
          ? `<div class="panel"><h2>${focus.kind === "income" ? "收入" : "支出"} · ${escapeHtml(focus.category)}</h2>
            <table><thead><tr><th>日期</th><th>原币</th><th>约合人民币</th><th>备注</th></tr></thead><tbody>
            ${focus.items
              .map(
                (e) => `<tr><td>${escapeHtml(e.date)}</td><td>${escapeHtml(money(e.amount, e.currency))}</td><td>${cny(toCny(e.amount, e.currency, state.rates))}</td><td>${escapeHtml(e.note)}</td></tr>`
              )
              .join("")}
            </tbody></table></div>`
          : ""
      }
    `;
    $("view-category").querySelectorAll(".cat-item").forEach((el) => {
      el.addEventListener("click", () => {
        categoryFocus = el.dataset.key;
        renderCategory();
      });
    });
  }

  function filteredLedger() {
    const m = monthInput.value || currentMonth();
    return state.entries
      .filter((e) => (e.date || "").startsWith(m) || ledgerFilter.kind === "all-time")
      .filter((e) => ledgerFilter.kind === "all" || ledgerFilter.kind === "all-time" || e.kind === ledgerFilter.kind)
      .filter((e) => ledgerFilter.category === "all" || e.category === ledgerFilter.category)
      .filter((e) => ledgerFilter.currency === "all" || e.currency === ledgerFilter.currency)
      .filter((e) => {
        if (!ledgerFilter.q) return true;
        const blob = `${e.note} ${e.category} ${e.counterparty} ${e.amount} ${e.currency}`.toLowerCase();
        return blob.includes(ledgerFilter.q.toLowerCase());
      })
      .sort((a, b) => (a.date < b.date ? 1 : -1));
  }

  function renderLedger() {
    const cats = ["all", ...INCOME_CATS, ...EXPENSE_CATS, "垫付"];
    const rows = filteredLedger();
    $("view-ledger").innerHTML = `
      <div class="panel">
        <h2>流水</h2>
        <div class="filters">
          <label>类型
            <select id="fKind">
              <option value="all">本月全部</option>
              <option value="income">收入</option>
              <option value="expense">支出</option>
              <option value="advance">垫付</option>
              <option value="repay">收回垫付</option>
            </select>
          </label>
          <label>分类
            <select id="fCat">${cats.map((c) => `<option value="${c}">${c === "all" ? "全部" : c}</option>`).join("")}</select>
          </label>
          <label>货币
            <select id="fCur"><option value="all">全部</option>${CURRENCIES.map((c) => `<option>${c}</option>`).join("")}</select>
          </label>
          <label>搜索 <input id="fQ" type="search" placeholder="备注、对方、金额" /></label>
        </div>
        ${
          rows.length
            ? `<div class="table-wrap"><table><thead><tr><th>日期</th><th>类型</th><th>分类</th><th>原币</th><th>约合人民币</th><th>备注</th><th></th></tr></thead><tbody>
              ${rows
                .map(
                  (e) => `<tr>
                  <td>${escapeHtml(e.date)}</td>
                  <td>${kindLabel(e.kind)}</td>
                  <td>${escapeHtml(e.category)}</td>
                  <td><span class="pill ${e.currency === "USD" ? "usd" : ""}">${escapeHtml(money(e.amount, e.currency))}</span></td>
                  <td>${cny(toCny(e.amount, e.currency, state.rates))}</td>
                  <td>${escapeHtml([e.counterparty, e.note].filter(Boolean).join(" · "))}${e.source === "alipay" ? " · 导入" : ""}</td>
                  <td class="actions">
                    <button type="button" class="ghost edit-btn" data-id="${e.id}">改</button>
                    <button type="button" class="danger del-btn" data-id="${e.id}">删</button>
                  </td>
                </tr>`
                )
                .join("")}
            </tbody></table></div>`
            : `<p class="empty">没有符合条件的流水。</p>`
        }
      </div>
    `;
    $("fKind").value = ledgerFilter.kind === "all-time" ? "all" : ledgerFilter.kind;
    $("fCat").value = ledgerFilter.category;
    $("fCur").value = ledgerFilter.currency;
    $("fQ").value = ledgerFilter.q;
    $("fKind").onchange = () => {
      ledgerFilter.kind = $("fKind").value;
      renderLedger();
    };
    $("fCat").onchange = () => {
      ledgerFilter.category = $("fCat").value;
      renderLedger();
    };
    $("fCur").onchange = () => {
      ledgerFilter.currency = $("fCur").value;
      renderLedger();
    };
    $("fQ").oninput = () => {
      ledgerFilter.q = $("fQ").value;
      renderLedger();
    };
    $("view-ledger").querySelectorAll(".del-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.id;
        const target = state.entries.find((e) => e.id === id);
        state.entries = state.entries.filter((e) => e.id !== id && e.advanceId !== id);
        if (target && target.kind === "repay" && target.advanceId) {
          const adv = state.entries.find((e) => e.id === target.advanceId);
          if (adv) adv.repaid = false;
        }
        save();
        showBanner("已删除。");
        renderLedger();
      });
    });
    $("view-ledger").querySelectorAll(".edit-btn").forEach((btn) => {
      btn.addEventListener("click", () => openEdit(btn.dataset.id));
    });
  }

  function fillCurrencySelect(select) {
    select.innerHTML = CURRENCIES.map((c) => `<option>${c}</option>`).join("");
  }

  function openEdit(id) {
    const e = state.entries.find((x) => x.id === id);
    if (!e) return;
    const form = $("editForm");
    fillCurrencySelect(form.currency);
    form.id.value = e.id;
    form.date.value = e.date;
    form.kind.value = e.kind;
    form.amount.value = e.amount;
    form.currency.value = e.currency;
    form.note.value = e.note || "";
    form.counterparty.value = e.counterparty || "";
    const cats = catsFor(e.kind);
    form.category.innerHTML = cats.map((c) => `<option>${c}</option>`).join("");
    form.category.value = cats.includes(e.category) ? e.category : cats[0];
    $("editDialog").showModal();
  }

  function renderImport() {
    $("view-import").innerHTML = `
      <div class="panel">
        <h2>导入账单</h2>
        <p>第一期支持<strong>支付宝导出的 CSV</strong>（「用于个人对账」那种）。文件前面可以有说明文字。常见编码 UTF-8 或 GBK 都能试。</p>
        <ol>
          <li>支付宝：我的 → 账单 → 右上角 → 开具交易流水证明 → 用于个人对账 → 导出 CSV。</li>
          <li>把 CSV 选进来。先预览，再确认写入这本总账。</li>
          <li>「不计收支」会跳过。导入后请自己改分类。</li>
        </ol>
        <p class="muted">也可先下载示例文件试一次：<a href="samples/alipay-个人对账示例.csv" download>alipay-个人对账示例.csv</a></p>
        <label>选择 CSV 文件 <input id="csvFile" type="file" accept=".csv,text/csv" /></label>
        <div id="importPreview"></div>
      </div>
    `;
    $("csvFile").addEventListener("change", async (ev) => {
      const file = ev.target.files && ev.target.files[0];
      if (!file) return;
      try {
        const buf = await file.arrayBuffer();
        const text = decodeBillBytes(buf);
        importDraft = parseAlipay(text);
        const box = $("importPreview");
        box.innerHTML = `
          <p class="preview-ok">将导入 ${importDraft.ready.length} 笔</p>
          <p class="preview-skip">跳过 ${importDraft.skipped.length} 笔</p>
          ${
            importDraft.ready.length
              ? `<table><thead><tr><th>日期</th><th>类型</th><th>分类</th><th>金额</th><th>备注</th></tr></thead><tbody>
                ${importDraft.ready
                  .slice(0, 30)
                  .map(
                    (e) => `<tr><td>${escapeHtml(e.date)}</td><td>${kindLabel(e.kind)}</td><td>${escapeHtml(e.category)}</td><td>${escapeHtml(money(e.amount, e.currency))}</td><td>${escapeHtml(e.note)}</td></tr>`
                  )
                  .join("")}
              </tbody></table>`
              : ""
          }
          ${
            importDraft.skipped.length
              ? `<details><summary>看看跳过的</summary><ul>${importDraft.skipped
                  .slice(0, 40)
                  .map((s) => `<li>${escapeHtml(s.date)} · ${escapeHtml(s.reason)} · ${escapeHtml(s.note)}</li>`)
                  .join("")}</ul></details>`
              : ""
          }
          <div class="actions" style="margin-top:12px">
            <button type="button" class="primary" id="confirmImport" ${importDraft.ready.length ? "" : "disabled"}>确认导入这 ${importDraft.ready.length} 笔</button>
          </div>
        `;
        $("confirmImport")?.addEventListener("click", () => {
          if (!importDraft) return;
          state.entries.push(...importDraft.ready);
          const n = importDraft.ready.length;
          importDraft = null;
          ledgerFilter = { kind: "all", category: "all", currency: "all", q: "" };
          save();
          showBanner(`已导入 ${n} 笔支付宝流水。分类不对可以到流水里改。`);
          setView("ledger");
        });
      } catch (err) {
        $("importPreview").innerHTML = `<p class="preview-skip">${escapeHtml(err.message || "读文件失败")}</p>`;
      }
    });
  }

  function renderRates() {
    $("view-rates").innerHTML = `
      <div class="panel">
        <h2>汇率</h2>
        <p class="muted">填「1 单位外币 = 多少人民币」。本月汇总用这张表换算。不是实时银行牌价，请按你实际换汇或常用价来改。</p>
        <form id="rateForm" class="stack">
          ${CURRENCIES.filter((c) => c !== "CNY")
            .map(
              (c) => `<label>1 ${c} = <input name="${c}" type="number" min="0.0001" step="0.0001" value="${state.rates[c]}" /> 人民币</label>`
            )
            .join("")}
          <button class="primary" type="submit">保存汇率</button>
        </form>
      </div>
    `;
    $("rateForm").addEventListener("submit", (ev) => {
      ev.preventDefault();
      const form = ev.target;
      for (const c of CURRENCIES) {
        if (c === "CNY") continue;
        const v = Number(form[c].value);
        if (v > 0) state.rates[c] = v;
      }
      save();
      showBanner("汇率已保存。本月汇总已按新汇率计算。");
    });
  }

  function render() {
    if (view === "month") renderMonth();
    if (view === "record") renderRecord();
    if (view === "advance") renderAdvance();
    if (view === "category") renderCategory();
    if (view === "ledger") renderLedger();
    if (view === "import") renderImport();
    if (view === "rates") renderRates();
  }

  document.querySelectorAll(".nav button").forEach((btn) => {
    btn.addEventListener("click", () => setView(btn.dataset.view));
  });

  monthInput.value = currentMonth();
  monthInput.addEventListener("change", () => render());

  $("resetSampleBtn").addEventListener("click", () => {
    if (!confirm("恢复示例数据？你后来记的和导入的会被替换。")) return;
    state = freshState();
    save();
    showBanner("已恢复示例数据。");
    render();
  });

  $("editForm").addEventListener("submit", (ev) => {
    const submitter = ev.submitter;
    if (!submitter || submitter.value !== "save") return;
    ev.preventDefault();
    const form = $("editForm");
    const e = state.entries.find((x) => x.id === form.id.value);
    if (!e) return;
    e.date = form.date.value;
    e.kind = form.kind.value;
    e.amount = Number(form.amount.value);
    e.currency = form.currency.value;
    e.category = e.kind === "advance" || e.kind === "repay" ? "垫付" : form.category.value;
    e.note = form.note.value.trim();
    e.counterparty = form.counterparty.value.trim();
    e.rate = rateOf(e.currency, state.rates);
    if (e.kind !== "advance") e.repaid = e.kind === "repay";
    save();
    $("editDialog").close();
    showBanner("已改好。");
    render();
  });

  $("editForm").kind.addEventListener("change", () => {
    const form = $("editForm");
    const cats = catsFor(form.kind.value);
    form.category.innerHTML = cats.map((c) => `<option>${c}</option>`).join("");
  });

  fillCurrencySelect($("editForm").currency);
  save();
  render();
})();
