/** Version notes — an always-on chip beside the brand that opens the notes for the running version. */
(() => {
  const PLUGIN_ID = "harness-update-notes";
  const REPO = "deepseek-ai/deepseek-harness";
  const TAG_PREFIX = "deepseek-harness-v";
  const CACHE_MS = 60 * 60 * 1000;
  const CHIP_ID = "harness-version-chip";


  /* ---------- current version discovery ---------- */
  const VERSION_RE = /^v?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)$/;
  function fromUserAgent() {
    const ua = String(navigator.userAgent || "");
    const matches = ua.match(/[A-Za-z][A-Za-z ._-]*\/\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?/g) || [];
    const versions = matches.map((item) => item.split("/").pop()).filter((v) => VERSION_RE.test(v));
    const preferred = versions.find((v) => v.includes("-")) || versions[0] || "";
    return { version: preferred, ua: ua.slice(0, 220), versions: versions.slice(0, 6) };
  }
  function fromGlobals() {
    const found = [];
    const visit = (value, path, depth) => {
      if (depth > 3 || value === null || typeof value !== "object") return;
      let keys = [];
      try { keys = Object.keys(value); } catch (e) { return; }
      for (const key of keys.slice(0, 30)) {
        let next;
        try { next = value[key]; } catch (e) { continue; }
        if (typeof next === "string" && VERSION_RE.test(next) && /version/i.test(key)) found.push({ path: path + "." + key, value: next });
        else if (next && typeof next === "object" && depth < 2) visit(next, path + "." + key, depth + 1);
      }
    };
    let keys = [];
    try { keys = Object.keys(window); } catch (e) { /* ignore */ }
    for (const key of keys.slice(0, 120)) {
      if (!/boot|version|harness|config|app/i.test(key)) continue;
      try { visit(window[key], key, 0); } catch (e) { /* ignore */ }
    }
    const preferred = found.find((item) => item.value.includes("-") && /version/i.test(item.path)) || found[0];
    return { version: preferred ? preferred.value.replace(/^v/, "") : "", source: preferred ? preferred.path : "", candidates: found.slice(0, 6) };
  }
  function detectVersion() {
    const ua = fromUserAgent();
    if (ua.version) return { version: ua.version.replace(/^v/, ""), source: "userAgent", candidates: [{ path: "userAgent", value: ua.version }], ua: ua.ua, versions: ua.versions };
    const globals = fromGlobals();
    return { version: globals.version, source: globals.source, candidates: globals.candidates, ua: ua.ua, versions: ua.versions };
  }

  const versionInfo = detectVersion();
  const currentVersion = versionInfo.version;
  const shortLabel = (version) => (version || "").replace(/^v?(\d+\.\d+\.\d+)-/, "") || (version || "版本");

  /* ---------- release notes ---------- */
  const cache = new Map();
  const toText = (body) => typeof body === "string"
    ? body.replace(/<h3[^>]*>/gi, "\n## ").replace(/<\/h3>/gi, "\n").replace(/<[^>]+>/g, "")
        .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/`/g, "").replace(/\n{3,}/g, "\n\n").trim()
    : "";

  async function loadNotes(version) {
    const key = version || "latest";
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < CACHE_MS) return hit.value;
    const res = await fetch("https://api.github.com/repos/" + REPO + "/releases?per_page=10", { headers: { accept: "application/vnd.github+json" } });
    if (!res.ok) throw new Error("HTTP " + res.status);
    const list = await res.json();
    const tag = version;
    const matches = (release) => {
      if (!release) return false;
      const name = String(release.tag_name || "");
      const title = String(release.name || "").replace(/^v/, "");
      return name === version || name.endsWith("v" + version) || name.endsWith("/" + version) || title === version;
    };
    const rel = Array.isArray(list) ? list.find(matches) : null;
    const value = { text: rel ? toText(rel.body) : "", publishedAt: rel ? rel.published_at : "", url: rel ? rel.html_url : "https://github.com/" + REPO + "/releases/tag/" + encodeURIComponent(version) };
    cache.set(key, { at: Date.now(), value });
    return value;
  }

  /* ---------- overlay ---------- */
  let overlay = null;
  const onKey = (event) => { if (event.key === "Escape") closeOverlay(); };
  function closeOverlay() {
    if (!overlay) return;
    const node = overlay;
    overlay = null;
    document.removeEventListener("keydown", onKey);
    node.style.opacity = "0";
    setTimeout(() => { try { node.remove(); } catch (e) { /* ignore */ } }, 120);
  }

  const el = (tag, style, text) => {
    const node = document.createElement(tag);
    if (style) node.style.cssText = style;
    if (text !== undefined) node.textContent = text;
    return node;
  };

  /** Render the release body: headings, bullets and inline code, without a markdown library. */
  function renderNotes(container, text) {
    container.textContent = "";
    if (!text) {
      container.appendChild(el("div", "opacity:.65", "该版本没有单独的更新说明。"));
      return;
    }
    const blocks = text.split("\n");
    let list = null;
    const flush = () => { list = null; };
    for (const rawLine of blocks) {
      const line = rawLine.trim();
      if (line === "") { flush(); continue; }
      if (line.startsWith("## ")) {
        flush();
        container.appendChild(el("div", "font-size:13px;font-weight:600;letter-spacing:.01em;margin:22px 0 8px;opacity:.95", line.slice(3)));
        container.appendChild(el("div", "height:1px;background:var(--border-subtle,#ffffff14);margin-bottom:10px"));
        continue;
      }
      if (line.startsWith("- ")) {
        if (!list) { list = el("div", "display:flex;flex-direction:column;gap:6px;margin:2px 0 4px"); container.appendChild(list); }
        const row = el("div", "display:flex;gap:8px;align-items:flex-start");
        const dot = el("span", "width:4px;height:4px;border-radius:50%;background:currentColor;opacity:.45;margin-top:9px;flex:0 0 auto");
        row.appendChild(dot);
        row.appendChild(inline(line.slice(2)));
        list.appendChild(row);
        continue;
      }
      if (/^\d+\.\s/.test(line)) {
        flush();
        const row = el("div", "display:flex;gap:8px;margin:2px 0");
        row.appendChild(el("span", "opacity:.5;min-width:16px", line.split(".")[0] + "."));
        row.appendChild(inline(line.replace(/^\d+\.\s/, "")));
        container.appendChild(row);
        continue;
      }
      flush();
      container.appendChild(el("div", "margin:2px 0", line));
    }
  }

  /** Split `code` spans so they get a monospace treatment. */
  function inline(text) {
    const wrap = el("div", "flex:1 1 auto");
    const parts = String(text).split(/`([^`]+)`/);
    parts.forEach((part, index) => {
      if (part === "") return;
      if (index % 2 === 1) {
        const code = el("code", "font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px;padding:1px 5px;border-radius:5px;background:var(--border-subtle,#ffffff12);white-space:nowrap", part);
        wrap.appendChild(code);
      } else {
        wrap.appendChild(document.createTextNode(part));
      }
    });
    return wrap;
  }

  function openOverlay(version) {
    closeOverlay();
    const veil = el("div", "position:fixed;inset:0;background:rgba(0,0,0,.36);backdrop-filter:blur(3px);-webkit-backdrop-filter:blur(3px);z-index:12000;display:flex;align-items:center;justify-content:center;padding:40px;opacity:0;transition:opacity .12s ease");
    veil.addEventListener("click", (e) => { if (e.target === veil) closeOverlay(); });

    const card = el("div", "width:min(760px,100%);max-height:76vh;display:flex;flex-direction:column;border-radius:16px;background:var(--surface-raised,#1c1d20);color:var(--text-primary,#eee);border:1px solid var(--border-subtle,#ffffff1a);box-shadow:0 32px 80px rgba(0,0,0,.5),0 2px 8px rgba(0,0,0,.35);font-size:14px;line-height:1.7;transform:translateY(6px) scale(.995);transition:transform .12s ease");
    card.addEventListener("click", (e) => e.stopPropagation());

    const head = el("div", "display:flex;align-items:flex-start;gap:12px;padding:24px 28px 14px");
    const titles = el("div", "flex:1 1 auto;min-width:0");
    const titleRow = el("div", "display:flex;align-items:center;gap:10px;flex-wrap:wrap");
    titleRow.appendChild(el("div", "font-size:19px;font-weight:600;letter-spacing:-.01em", version ? "版本 " + version : "版本说明"));
    if (version) titleRow.appendChild(el("span", "font-size:11px;line-height:18px;padding:0 7px;border-radius:999px;border:1px solid var(--border-subtle,#ffffff1f);opacity:.75", /-/.test(version) ? "预发布" : "正式版"));
    titles.appendChild(titleRow);
    const meta = el("div", "margin-top:4px;font-size:12px;opacity:.6", "正在读取发布说明…");
    titles.appendChild(meta);
    head.appendChild(titles);
    const close = el("button", "width:26px;height:26px;flex:0 0 auto;display:inline-flex;align-items:center;justify-content:center;border-radius:8px;border:1px solid transparent;background:transparent;color:inherit;opacity:.55;cursor:pointer;font-size:16px;line-height:1", "×");
    close.type = "button";
    close.title = "关闭";
    close.addEventListener("click", closeOverlay);
    head.appendChild(close);
    card.appendChild(head);

    const body = el("div", "padding:4px 28px 8px;overflow:auto;flex:1 1 auto;font-size:13.5px");
    body.appendChild(el("div", "opacity:.6", "正在读取…"));
    card.appendChild(body);

    const foot = el("div", "display:flex;align-items:center;justify-content:flex-end;gap:8px;padding:14px 28px 20px;border-top:1px solid var(--border-subtle,#ffffff14);margin-top:6px");
    let lastUrl = "https://github.com/" + REPO + "/releases";
    const ghost = (text, handler) => {
      const b = el("button", "height:30px;padding:0 12px;border-radius:8px;border:1px solid transparent;background:transparent;color:inherit;font-size:13px;opacity:.8;cursor:pointer", text);
      b.type = "button";
      b.addEventListener("click", handler);
      return b;
    };
    const primary = el("button", "height:30px;padding:0 14px;border-radius:8px;border:1px solid transparent;background:var(--accent,#4f7cff);color:#fff;font-size:13px;font-weight:500;cursor:pointer", "在浏览器打开");
    primary.type = "button";
    primary.addEventListener("click", () => { try { window.open(lastUrl, "_blank", "noopener"); } catch (e) { console.error(e); } });
    foot.appendChild(ghost("关闭", closeOverlay));
    foot.appendChild(primary);
    card.appendChild(foot);

    veil.appendChild(card);
    document.body.appendChild(veil);
    overlay = veil;
    requestAnimationFrame(() => { veil.style.opacity = "1"; card.style.transform = "translateY(0) scale(1)"; });
    document.addEventListener("keydown", onKey);

    if (!version) { meta.textContent = "无法读取当前运行版本"; body.textContent = ""; body.appendChild(el("div", "opacity:.65", "未读取到当前运行版本，无法匹配发布说明。")); return; }
    loadNotes(version).then((value) => {
      lastUrl = value.url || lastUrl;
      meta.textContent = "来自 GitHub 的发布说明" + (value.publishedAt ? " · " + new Date(value.publishedAt).toLocaleDateString("zh-CN") : "");
      renderNotes(body, value.text);
    }, (err) => {
      meta.textContent = "读取失败";
      body.textContent = "";
      body.appendChild(el("div", "opacity:.75", "读取更新说明失败：" + (err && err.message ? err.message : String(err))));
    });
  }

  /* ---------- brand chip ---------- */
  function brandHost() {
    const selectors = ['[class*="brand"]', '[class*="Brand"]'];
    let brand = null;
    for (const selector of selectors) {
      for (const el of document.querySelectorAll(selector)) {
        const rect = el.getBoundingClientRect();
        if (rect.top < 80 && rect.width > 60) { brand = el; break; }
      }
      if (brand) break;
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

  function ensureChip() {
    const existing = document.getElementById(CHIP_ID);
    const host = brandHost();
    if (!host) return;
    if (existing) { if (existing.parentElement !== host) { try { host.appendChild(existing); } catch (e) { /* ignore */ } } return; }
    const chip = document.createElement("button");
    chip.type = "button";
    chip.id = CHIP_ID;
    chip.textContent = shortLabel(currentVersion);
    chip.title = currentVersion ? "当前版本 " + currentVersion + "：查看本版更新说明" : "查看版本更新说明";
    chip.style.cssText = "margin-left:auto;height:22px;display:inline-flex;align-items:center;padding:0 10px;border-radius:999px;border:1px solid var(--border-strong,#8886);background:transparent;color:inherit;font-size:12px;font-weight:500;line-height:1;letter-spacing:.01em;cursor:pointer;opacity:.9;flex:0 0 auto";
    chip.addEventListener("click", (event) => { event.preventDefault(); event.stopPropagation(); openOverlay(currentVersion); });
    host.appendChild(chip);
    const rect = chip.getBoundingClientRect();
  }

  let observer = null;
  function startWatching() {
    if (observer) return;
    let queued = false;
    observer = new MutationObserver(() => {
      if (queued) return;
      queued = true;
      setTimeout(() => { queued = false; try { ensureChip(); } catch (e) { /* ignore */ } }, 120);
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }

  window.__ModuleLoader__.load({
    id: PLUGIN_ID,
    factory: () => {
      const exports = {};
      Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
      exports.inject = [];
      exports.apply = function apply(ctx) {
        if (typeof window === "undefined") return;
        startWatching();
        ensureChip();
        setTimeout(ensureChip, 900);
        setTimeout(ensureChip, 2500);
        ctx.effect(() => () => { if (observer) { observer.disconnect(); observer = null; } });
      };
      return exports;
    }
  });
})();
