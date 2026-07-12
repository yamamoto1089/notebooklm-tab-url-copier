declare namespace chrome {
  namespace tabs {
    interface Tab {
      index: number;
      url?: string;
    }

    interface QueryInfo {
      currentWindow?: boolean;
    }

    function query(queryInfo: QueryInfo): Promise<Tab[]>;
  }
}

type ExcludedReason = "nonHttpUrl" | "duplicate";

interface TabUrlResult {
  urls: string[];
  excluded: Record<ExcludedReason, number>;
}

const summaryElement = getElement<HTMLParagraphElement>("summary");
const previewElement = getElement<HTMLTextAreaElement>("urlPreview");
const copyableCountElement = getElement<HTMLSpanElement>("copyableCount");
const excludedCountElement = getElement<HTMLSpanElement>("excludedCount");
const copyButton = getElement<HTMLButtonElement>("copyButton");
const refreshButton = getElement<HTMLButtonElement>("refreshButton");
const statusElement = getElement<HTMLParagraphElement>("status");

let currentUrls: string[] = [];

refreshButton.addEventListener("click", () => {
  void loadActiveWindowUrls();
});

copyButton.addEventListener("click", () => {
  void copyCurrentUrls();
});

document.addEventListener("DOMContentLoaded", () => {
  void loadActiveWindowUrls();
});

function getElement<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);

  if (!element) {
    throw new Error(`Missing element: ${id}`);
  }

  return element as T;
}

async function loadActiveWindowUrls(): Promise<void> {
  setStatus("");
  summaryElement.textContent = "読み込み中...";
  copyButton.disabled = true;

  try {
    const tabs = await chrome.tabs.query({ currentWindow: true });
    const result = collectCopyableUrls(tabs);

    currentUrls = result.urls;
    renderResult(result);
  } catch (error) {
    currentUrls = [];
    previewElement.value = "";
    renderCounts(0, 0);
    summaryElement.textContent = "URLを取得できませんでした。";
    setStatus(getErrorMessage(error), "error");
  }
}

function collectCopyableUrls(tabs: chrome.tabs.Tab[]): TabUrlResult {
  const sortedTabs = [...tabs].sort((a, b) => a.index - b.index);
  const urls: string[] = [];
  const seenUrls = new Set<string>();
  const excluded: Record<ExcludedReason, number> = {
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

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

function renderResult(result: TabUrlResult): void {
  const excludedTotal = getExcludedTotal(result.excluded);

  previewElement.value = result.urls.join("\n");
  renderCounts(result.urls.length, excludedTotal);
  copyButton.disabled = result.urls.length === 0;

  if (result.urls.length === 0) {
    summaryElement.textContent = "コピー対象のURLはありません。";
    return;
  }

  const excludedText =
    excludedTotal > 0 ? ` / ${excludedTotal}件除外` : "";
  summaryElement.textContent = `${result.urls.length}件のURLをコピーできます${excludedText}`;
}

function renderCounts(copyableCount: number, excludedCount: number): void {
  copyableCountElement.textContent = `コピー対象: ${copyableCount}件`;
  excludedCountElement.textContent = `除外: ${excludedCount}件`;
}

async function copyCurrentUrls(): Promise<void> {
  if (currentUrls.length === 0) {
    setStatus("コピー対象のURLがありません。", "error");
    return;
  }

  const text = currentUrls.join("\n");

  try {
    await writeClipboardText(text);
    setStatus(`${currentUrls.length}件のURLをコピーしました。`);
  } catch (error) {
    setStatus(getErrorMessage(error), "error");
  }
}

async function writeClipboardText(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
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

function getExcludedTotal(excluded: Record<ExcludedReason, number>): number {
  return Object.values(excluded).reduce((total, count) => total + count, 0);
}

function setStatus(message: string, tone: "normal" | "error" = "normal"): void {
  statusElement.textContent = message;
  statusElement.classList.toggle("error", tone === "error");
}

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }

  return "予期しないエラーが発生しました。";
}
