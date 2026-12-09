// DualSubtitle background service worker
// 翻訳API中継 + ライセンス（Stripe + license-api、共通モジュール licensing/license-client.classic.js）

importScripts(
  'logger.js',
  'licensing/license-client.classic.js',
  'licensing/license-config.js',
  'licensing/license.js'
);

const REVALIDATE_ALARM = 'dualsub_revalidate_license';

// ===== ライセンス =====

// ライセンスを検証する（24 時間たっていなければ通信しない）。旧 LS キーの移行もここで行う
async function revalidateLicense(force = false) {
  try {
    const status = await DualSubLicense.revalidateIfNeeded(force);
    DualSubLogger.info('license status:', status.reason);
    return status;
  } catch (err) {
    DualSubLogger.warn('license revalidation failed —', err);
    return null;
  }
}

function ensureRevalidateAlarm() {
  chrome.alarms.get(REVALIDATE_ALARM, (alarm) => {
    if (chrome.runtime.lastError) {
      DualSubLogger.warn('alarms.get failed —', chrome.runtime.lastError.message);
      return;
    }
    if (!alarm) chrome.alarms.create(REVALIDATE_ALARM, { periodInMinutes: 60 * 24 });
  });
}

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === REVALIDATE_ALARM) revalidateLicense(true);
});

chrome.runtime.onInstalled.addListener(() => {
  ensureRevalidateAlarm();
  revalidateLicense();
});

chrome.runtime.onStartup.addListener(() => {
  ensureRevalidateAlarm();
  revalidateLicense();
});

// ===== メッセージハンドラ =====

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === 'PING') {
    sendResponse({ ok: true });
    return false;
  }

  if (msg.type === 'TRANSLATE') {
    handleTranslate(msg.text, msg.targetLang || 'ja')
      .then(translation => sendResponse({ translation }))
      .catch(err => {
        DualSubLogger.warn('translate failed —', err);
        sendResponse({ translation: '' });
      });
    return true;
  }

  if (msg.type === 'REVALIDATE_LICENSE') {
    // ポップアップを開いたときに呼ばれる。24 時間たっていれば検証する（移行処理を SW に一本化して競合を防ぐ）
    revalidateLicense(Boolean(msg.force)).then(status => {
      sendResponse({ ok: Boolean(status), isPro: Boolean(status && status.isPro) });
    });
    return true;
  }

  return false;
});

// ===== 翻訳 =====

async function handleTranslate(text, targetLang) {
  const url =
    'https://translate.googleapis.com/translate_a/single' +
    '?client=gtx&sl=auto&tl=' + encodeURIComponent(targetLang) +
    '&dt=t&q=' + encodeURIComponent(text);

  const r = await fetch(url);
  if (!r.ok) throw new Error('translate HTTP ' + r.status);
  const data = await r.json();
  const parts = data[0];
  if (!Array.isArray(parts)) return '';
  return parts.map(p => p[0] || '').join('');
}
