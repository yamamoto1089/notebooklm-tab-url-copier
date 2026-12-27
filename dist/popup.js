"use strict";
const sourceSelect = getElement("source");
const summaryElement = getElement("summary");
const previewElement = getElement("urlPreview");
const copyableCountElement = getElement("copyableCount");
const excludedCountElement = getElement("excludedCount");
const copyButton = getElement("copyButton");
const refreshButton = getElement("refreshButton");
const statusElement = getElement("status");
let currentUrls = [];
refreshButton.addEventListener("click", () => {
    void loadUrls();
});
sourceSelect.addEventListener("change", () => {
    void loadUrls();
});
copyButton.addEventListener("click", () => {
    void copyCurrentUrls();
});
document.addEventListener("DOMContentLoaded", () => {
    void loadUrls();
});
function getElement(id) {
    const element = document.getElementById(id);
    if (!element) {
        throw new Error(`Missing element: ${id}`);
    }
    return element;
}
async function loadUrls() {
    setStatus("");
    summaryElement.textContent = "読み込み中...";
    copyButton.disabled = true;
    sourceSelect.disabled = true;
    refreshButton.disabled = true;
    try {
        const result = sourceSelect.value === "page"
            ? await loadPageUrls()
            : collectCopyableUrls(await chrome.tabs.query({ currentWindow: true }));
        currentUrls = result.urls;
        renderResult(result);
    }
    catch (error) {
        currentUrls = [];
        previewElement.value = "";
        renderCounts(0, 0);
        summaryElement.textContent = "URLを取得できませんでした。";
        setStatus(getErrorMessage(error), "error");
    }
    finally {
        sourceSelect.disabled = false;
        refreshButton.disabled = false;
    }
}
async function loadPageUrls() {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.id === undefined || !tab.url || !isHttpUrl(tab.url)) {
        throw new Error("YouTube・note・はてなブログのページで開いてください。");
    }
    const [injection] = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: collectPageUrls,
    });
    const result = injection?.result;
    if (!result) {
        throw new Error("ページからURLを取得できませんでした。");
    }
    if ("error" in result) {
        throw new Error(result.error);
    }
    return { urls: result.urls, excluded: { nonHttpUrl: 0, duplicate: 0 } };
}
// Runs inside the web page, so it must not reference anything outside itself.
async function collectPageUrls() {
    // shortcut: reads only links already loaded on YouTube/note, add auto-scroll if scrolling by hand gets tedious
    const visibleLinks = () => [...document.querySelectorAll("a[href]")].filter((link) => link.getClientRects().length > 0 &&
        !link.closest("header, footer, nav, aside, ytd-miniplayer"));
    const fetchLocs = async (url) => {
        const response = await fetch(url);
        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }
        const xml = new DOMParser().parseFromString(await response.text(), "text/xml");
        if (xml.querySelector("parsererror")) {
            throw new Error("サイトマップを解析できません");
        }
        return [...xml.querySelectorAll("loc")].map((loc) => loc.textContent?.trim() ?? "");
    };
    const { hostname } = location;
    const urls = new Set();
    if (hostname === "youtube.com" || hostname.endsWith(".youtube.com")) {
        for (const link of visibleLinks()) {
            const url = new URL(link.href);
            const id = url.pathname === "/watch"
                ? url.searchParams.get("v")
                : url.pathname.match(/^\/shorts\/([\w-]+)/)?.[1];
            if (id && url.hostname.endsWith("youtube.com")) {
                urls.add(`https://www.youtube.com/watch?v=${id}`);
            }
        }
        return { urls: [...urls] };
    }
    if (hostname === "note.com") {
        for (const link of visibleLinks()) {
            // Articles on a custom domain have no user name before /n/.
            if (/^(\/[^/]+)?\/n\/n[0-9a-f]+$/.test(link.pathname)) {
                urls.add(link.origin + link.pathname);
            }
        }
        return { urls: [...urls] };
    }
    const { adminDomain, blogUri } = document.documentElement.dataset;
    if (adminDomain === "//blog.hatena.ne.jp" && blogUri) {
        try {
            const sitemaps = await fetchLocs(new URL("sitemap.xml", blogUri).href);
            // One request at a time to go easy on the blog; any failure aborts so a partial list is never shown as complete.
            for (const sitemap of sitemaps.filter((url) => url.includes("sitemap_periodical"))) {
                for (const url of await fetchLocs(sitemap)) {
                    urls.add(url);
                }
            }
            return { urls: [...urls] };
        }
        catch (error) {
            return { error: `はてなブログの記事一覧を取得できませんでした。(${String(error)})` };
        }
    }
    return { error: "このページは未対応です。YouTube・note・はてなブログで使えます。" };
}
function collectCopyableUrls(tabs) {
    const sortedTabs = [...tabs].sort((a, b) => a.index - b.index);
    const urls = [];
    const seenUrls = new Set();
    const excluded = {
        nonHttpUrl: 0,
        duplicate: 0,
    };
    for (const tab of sortedTabs) {
        const url = tab.url?.trim();
        if (!url || !isHttpUrl(url)) {
            excluded.nonHttpUrl += 1;
            continue;
        }
        if (seenUrls.has(url)) {
            excluded.duplicate += 1;
            continue;
        }
        seenUrls.add(url);
        urls.push(url);
    }
    return { urls, excluded };
}
function isHttpUrl(value) {
    try {
        const url = new URL(value);
        return url.protocol === "http:" || url.protocol === "https:";
    }
    catch {
        return false;
    }
}
function renderResult(result) {
    const excludedTotal = getExcludedTotal(result.excluded);
    previewElement.value = result.urls.join("\n");
    renderCounts(result.urls.length, excludedTotal);
    copyButton.disabled = result.urls.length === 0;
    if (result.urls.length === 0) {
        summaryElement.textContent = "コピー対象のURLはありません。";
        return;
    }
    const excludedText = excludedTotal > 0 ? ` / ${excludedTotal}件除外` : "";
    summaryElement.textContent = `${result.urls.length}件のURLをコピーできます${excludedText}`;
}
function renderCounts(copyableCount, excludedCount) {
    copyableCountElement.textContent = `コピー対象: ${copyableCount}件`;
    excludedCountElement.textContent = `除外: ${excludedCount}件`;
}
async function copyCurrentUrls() {
    if (currentUrls.length === 0) {
        setStatus("コピー対象のURLがありません。", "error");
        return;
    }
    const text = currentUrls.join("\n");
    try {
        await writeClipboardText(text);
        setStatus(`${currentUrls.length}件のURLをコピーしました。`);
    }
    catch (error) {
        setStatus(getErrorMessage(error), "error");
    }
}
async function writeClipboardText(text) {
    try {
        await navigator.clipboard.writeText(text);
    }
    catch {
        previewElement.focus();
        previewElement.select();
        const copied = document.execCommand("copy");
        previewElement.setSelectionRange(0, 0);
        previewElement.blur();
        if (!copied) {
            throw new Error("クリップボードへのコピーに失敗しました。");
        }
    }
}
function getExcludedTotal(excluded) {
    return Object.values(excluded).reduce((total, count) => total + count, 0);
}
function setStatus(message, tone = "normal") {
    statusElement.textContent = message;
    statusElement.classList.toggle("error", tone === "error");
}
function getErrorMessage(error) {
    if (error instanceof Error) {
        return error.message;
    }
    return "予期しないエラーが発生しました。";
}
