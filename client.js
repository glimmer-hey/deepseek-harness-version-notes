/** Version notes — always-on chip beside the brand; version and notes are cached locally. */
(() => {
  const PLUGIN_ID = "version-notes";
  const CHIP_ID = "version-notes-chip";
  const CACHE_KEY = PLUGIN_ID + ".cache.v1";
  const REPO = "deepseek-ai/deepseek-harness";
  const VERSION_RE = /^v?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)$/;

  /* ---------- cache: version + notes survive restarts, so boot needs no network ---------- */
  const readCache = () => {
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      const parsed = raw ? JSON.parse(raw) : null;
      return parsed && typeof parsed === "object" ? parsed : null;
    } catch (e) { return null; }
  };
  const writeCache = (value) => { try { localStorage.setItem(CACHE_KEY, JSON.stringify(value)); } catch (e) { /* ignore */ } };

  /* ---------- running version ---------- */
  function fromUserAgent() {
    const ua = String(navigator.userAgent || "");
    const matches = ua.match(/[A-Za-z][A-Za-z ._-]*\/\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?/g) || [];
    const versions = matches.map((item) => item.split("/").pop()).filter((v) => VERSION_RE.test(v));
    return versions.find((v) => v.indexOf("-") >= 0) || versions[0] || "";
  }
  function fromGlobals() {
    const found = [];
    const visit = (value, path, depth) => {
      if (depth > 2 || !value || typeof value !== "object") return;
      let keys = [];
      try { keys = Object.keys(value); } catch (e) { return; }
      for (const key of keys.slice(0, 30)) {
        let next;
        try { next = value[key]; } catch (e) { continue; }
        if (typeof next === "string" && VERSION_RE.test(next) && /version/i.test(key)) found.push(next);
        else if (next && typeof next === "object") visit(next, path + "." + key, depth + 1);
      }
    };
    let keys = [];
    try { keys = Object.keys(window); } catch (e) { /* ignore */ }
    for (const key of keys.slice(0, 120)) {
      if (!/boot|version|harness|config|app/i.test(key)) continue;
      try { visit(window[key], key, 0); } catch (e) { /* ignore */ }
    }
    const preferred = found.find((v) => v.indexOf("-") >= 0) || found[0] || "";
    return preferred.replace(/^v/, "");
  }
  const runningVersion = (fromUserAgent() || fromGlobals()).replace(/^v/, "");
  const shortLabel = (version) => (version || "").replace(/^v?\d+\.\d+\.\d+-/, "") || "版本";

  /* ---------- notes ---------- */
  const toText = (body) => typeof body === "string"
    ? body.replace(/<h3[^>]*>/gi, "\n## ").replace(/<\/h3>/gi, "\n").replace(/<[^>]+>/g, "")
        .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/`/g, "").replace(/\n{3,}/g, "\n\n").trim()
    : "";
  function matches(release, version) {
    if (!release) return false;
    const name = String(release.tag_name || "");
    const title = String(release.name || "").replace(/^v/, "");
    return name === version || name.endsWith("v" + version) || title === version;
  }
  async function fetchNotes(version) {
    const res = await fetch("https://api.github.com/repos/" + REPO + "/releases?per_page=10", { headers: { accept: "application/vnd.github+json" } });
    if (!res.ok) throw new Error("HTTP " + res.status);
    const list = await res.json();
    const rel = Array.isArray(list) ? list.find((item) => matches(item, version)) : null;
    return {
      version: version,
      text: rel ? toText(rel.body) : "",
      publishedAt: rel ? rel.published_at : "",
      url: rel ? rel.html_url : "https://github.com/" + REPO + "/releases/tag/" + encodeURIComponent(version),
      fetchedAt: Date.now()
    };
  }

  /* ---------- overlay ---------- */
  let overlay = null;
  const onKey = (event) => { if (event.key === "Escape") closeOverlay(); };
  const node = (tag, css, text) => { const el = document.createElement(tag); if (css) el.style.cssText = css; if (text !== undefined) el.textContent = text; return el; };
  function closeOverlay() {
    if (!overlay) return;
    const dying = overlay;
    overlay = null;
    document.removeEventListener("keydown", onKey);
    dying.style.opacity = "0";
    setTimeout(() => { try { dying.remove(); } catch (e) { /* ignore */ } }, 120);
  }
  function inline(text) {
    const wrap = node("div", "flex:1 1 auto");
    String(text).split(/`([^`]+)`/).forEach((part, index) => {
      if (part === "") return;
      if (index % 2 === 1) wrap.appendChild(node("code", "font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px;padding:1px 5px;border-radius:5px;background:var(--border-subtle,#ffffff12)", part));
      else wrap.appendChild(document.createTextNode(part));
    });
    return wrap;
  }
  function renderBody(container, text) {
    container.textContent = "";
    if (!text) { container.appendChild(node("div", "opacity:.65", "该版本没有单独的更新说明。")); return; }
    let list = null;
    for (const raw of text.split("\n")) {
      const line = raw.trim();
      if (!line) { list = null; continue; }
      if (line.indexOf("## ") === 0) {
        list = null;
        container.appendChild(node("div", "font-size:13px;font-weight:600;margin:20px 0 8px", line.slice(3)));
        container.appendChild(node("div", "height:1px;background:var(--border-subtle,#ffffff14);margin-bottom:10px"));
        continue;
      }
      if (line.indexOf("- ") === 0) {
        if (!list) { list = node("div", "display:flex;flex-direction:column;gap:6px;margin:2px 0 4px"); container.appendChild(list); }
        const row = node("div", "display:flex;gap:8px;align-items:flex-start");
        row.appendChild(node("span", "width:4px;height:4px;border-radius:50%;background:currentColor;opacity:.45;margin-top:9px;flex:0 0 auto"));
        row.appendChild(inline(line.slice(2)));
        list.appendChild(row);
        continue;
      }
      list = null;
      container.appendChild(node("div", "margin:2px 0", line));
    }
  }
  function openOverlay(version) {
    closeOverlay();
    const veil = node("div", "position:fixed;inset:0;background:rgba(0,0,0,.36);backdrop-filter:blur(3px);z-index:12000;display:flex;align-items:center;justify-content:center;padding:40px;opacity:0;transition:opacity .12s ease");
    veil.addEventListener("click", (event) => { if (event.target === veil) closeOverlay(); });
    const card = node("div", "width:min(760px,100%);max-height:76vh;display:flex;flex-direction:column;border-radius:16px;background:var(--surface-raised,#1c1d20);color:var(--text-primary,#eee);border:1px solid var(--border-subtle,#ffffff1a);box-shadow:0 32px 80px rgba(0,0,0,.5);font-size:14px;line-height:1.7");
    card.addEventListener("click", (event) => event.stopPropagation());
    const head = node("div", "display:flex;align-items:flex-start;gap:12px;padding:24px 28px 12px");
    const titles = node("div", "flex:1 1 auto;min-width:0");
    const titleRow = node("div", "display:flex;align-items:center;gap:10px;flex-wrap:wrap");
    titleRow.appendChild(node("div", "font-size:19px;font-weight:600", version ? "版本 " + version : "版本说明"));
    if (version) titleRow.appendChild(node("span", "font-size:11px;line-height:18px;padding:0 7px;border-radius:999px;border:1px solid var(--border-subtle,#ffffff1f);opacity:.75", version.indexOf("-") >= 0 ? "预发布" : "正式版"));
    titles.appendChild(titleRow);
    const meta = node("div", "margin-top:4px;font-size:12px;opacity:.6", "正在读取…");
    titles.appendChild(meta);
    head.appendChild(titles);
    const close = node("button", "width:26px;height:26px;flex:0 0 auto;border-radius:8px;border:1px solid transparent;background:transparent;color:inherit;opacity:.55;cursor:pointer;font-size:16px;line-height:1", "×");
    close.type = "button";
    close.addEventListener("click", closeOverlay);
    head.appendChild(close);
    card.appendChild(head);
    const body = node("div", "padding:4px 28px 8px;overflow:auto;flex:1 1 auto;font-size:13.5px");
    card.appendChild(body);
    const foot = node("div", "display:flex;justify-content:flex-end;gap:8px;padding:12px 28px 18px;border-top:1px solid var(--border-subtle,#ffffff14)");
    const ghost = node("button", "height:30px;padding:0 12px;border-radius:8px;border:1px solid transparent;background:transparent;color:inherit;font-size:13px;opacity:.8;cursor:pointer", "关闭");
    ghost.type = "button"; ghost.addEventListener("click", closeOverlay);
    const primary = node("button", "height:30px;padding:0 14px;border-radius:8px;border:1px solid transparent;background:var(--accent,#4f7cff);color:#fff;font-size:13px;font-weight:500;cursor:pointer", "在浏览器打开");
    primary.type = "button";
    foot.appendChild(ghost); foot.appendChild(primary);
    card.appendChild(foot);
    veil.appendChild(card);
    document.body.appendChild(veil);
    overlay = veil;
    document.addEventListener("keydown", onKey);
    requestAnimationFrame(() => { veil.style.opacity = "1"; });

    const cached = readCache();
    const apply = (value, fresh) => {
      meta.textContent = (fresh ? "来自 GitHub 的发布说明" : "本地缓存") + (value.publishedAt ? " · " + new Date(value.publishedAt).toLocaleDateString("zh-CN") : "");
      renderBody(body, value.text);
      primary.onclick = () => { try { window.open(value.url, "_blank", "noopener"); } catch (e) { /* ignore */ } };
    };
    if (cached && cached.version === version && cached.text) apply(cached, false);
    else { body.appendChild(node("div", "opacity:.6", "正在读取…")); }
    fetchNotes(version).then((value) => {
      writeCache(value);
      apply(value, true);
    }, (error) => {
      if (!(cached && cached.version === version)) {
        meta.textContent = "读取失败";
        body.textContent = "";
        body.appendChild(node("div", "opacity:.75", "读取更新说明失败：" + (error && error.message ? error.message : String(error))));
      }
    });
  }

  /* ---------- chip ---------- */
  function brandRow() {
    let brand = null;
    for (const el of document.querySelectorAll('[class*="brand"], [class*="Brand"]')) {
      const rect = el.getBoundingClientRect();
      if (rect.top < 80 && rect.width > 60) { brand = el; break; }
    }
    if (!brand) return null;
    let row = brand;
    for (let i = 0; i < 5 && row.parentElement; i += 1) {
      const rect = row.getBoundingClientRect();
      if (rect.width >= 200 || rect.height > 72) break;
      row = row.parentElement;
    }
    return row;
  }
  function paint(host, version, cached) {
    let chip = document.getElementById(CHIP_ID);
    if (!chip) {
      chip = node("button", "margin-left:auto;height:22px;display:inline-flex;align-items:center;padding:0 10px;border-radius:999px;border:1px solid var(--border-strong,#8886);background:transparent;color:inherit;font-size:12px;font-weight:500;cursor:pointer;flex:0 0 auto");
      chip.id = CHIP_ID;
      chip.type = "button";
      chip.addEventListener("click", (event) => { event.preventDefault(); event.stopPropagation(); openOverlay(chip.dataset.version || ""); });
    }
    if (chip.parentElement !== host) host.appendChild(chip);
    chip.dataset.version = version;
    chip.textContent = shortLabel(version);
    chip.title = version ? "当前版本 " + version + "：查看本版更新说明" : "查看版本更新说明";
    if (cached && cached.version === version) chip.dataset.cachedAt = String(cached.fetchedAt || "");
  }
  let observer = null;
  let attempt = 0;
  function ensureChip() {
    attempt += 1;
    const host = brandRow();
    if (!host) return;
    paint(host, runningVersion, readCache());
    const el = document.getElementById(CHIP_ID);
    if (!observer) {
      observer = new MutationObserver(() => {
        if (!document.getElementById(CHIP_ID)) { try { const again = brandRow(); if (again) paint(again, runningVersion, readCache()); } catch (e) { /* ignore */ } }
      });
      observer.observe(host, { childList: true });
    }
  }

  window.__ModuleLoader__.load({
    id: PLUGIN_ID,
    factory: () => {
      const exports = {};
      Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
      exports.inject = [];
      exports.apply = (ctx) => {
        if (typeof window === "undefined") return;
        const timers = [0, 300, 800, 1500, 2500, 4000].map((ms) => setTimeout(ensureChip, ms));
        // Safety net for a full brand-row replacement: one cheap check when the window regains focus.
        const revive = () => { if (!document.getElementById(CHIP_ID)) ensureChip(); };
        window.addEventListener("focus", revive);
        // Version only changes on restart: compare once, fetch notes only when it differs from cache.
        const cached = readCache();
        if (runningVersion && (!cached || cached.version !== runningVersion)) {
          setTimeout(() => { fetchNotes(runningVersion).then(writeCache, () => {}); }, 1200);
        }
        ctx.effect(() => () => {
          timers.forEach(clearTimeout);
          window.removeEventListener("focus", revive);
          if (observer) { observer.disconnect(); observer = null; }
        });
      };
      return exports;
    }
  });
})();
