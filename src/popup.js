// DualSubtitle popup.js
// ライセンスは DualSubLicense（licensing/license.js）経由で扱う。Pro 判定は chrome.storage.local の license_v2 のみ。

const FREE_LANG = 'ja';

// ===== Init =====

document.addEventListener('DOMContentLoaded', async () => {
  try {
    document.getElementById('version').textContent = 'v' + chrome.runtime.getManifest().version;

    const data = await chrome.storage.sync.get(['enabled', 'targetLang']);
    document.getElementById('toggle').checked = data.enabled !== false;

    const checkoutUrl = DualSubLicense.getCheckoutUrl('pro');
    document.getElementById('upgrade-link').href = checkoutUrl || '#';
    document.getElementById('manage-link').href = DualSubLicense.getPortalUrl() || '#';

    bindEvents();
    await render();

    // 24 時間たっていれば Service Worker で再検証してもらう（旧 LS キーの移行もここで進む）
    chrome.runtime.sendMessage({ type: 'REVALIDATE_LICENSE' }, () => {
      if (chrome.runtime.lastError) {
        DualSubLogger.warn('revalidate request failed —', chrome.runtime.lastError.message);
      }
    });

    // SW や他の画面での変更（解約で Free に戻ったなど）を反映する
    DualSubLicense.onChange(() => {
      render().catch(err => DualSubLogger.error('render failed —', err));
    });
  } catch (err) {
    DualSubLogger.error('popup init failed —', err);
    showStatus('Something went wrong. Please reopen this popup.', 'err');
  }
});

// ===== Events =====

function bindEvents() {
  // ON/OFF toggle
  const toggle = document.getElementById('toggle');
  toggle.addEventListener('change', () => {
    const enabled = toggle.checked;
    chrome.storage.sync.set({ enabled }).catch(err => DualSubLogger.error('save enabled failed —', err));
    sendToActiveYouTubeTab({ type: 'SET_ENABLED', enabled });
  });

  // Language selection (Pro only)
  document.getElementById('lang-select').addEventListener('change', async e => {
    const val = e.target.value;
    try {
      const status = await DualSubLicense.getStatus();
      if (!status.isPro && val !== FREE_LANG) {
        e.target.value = FREE_LANG;
        return;
      }
      await chrome.storage.sync.set({ targetLang: val });
      sendToActiveYouTubeTab({ type: 'SET_TARGET_LANG', targetLang: val });
    } catch (err) {
      DualSubLogger.error('language change failed —', err);
    }
  });

  document.getElementById('btn-activate').addEventListener('click', activateLicense);
  document.getElementById('license-input').addEventListener('keydown', e => {
    if (e.key === 'Enter') activateLicense();
  });
  document.getElementById('btn-deactivate').addEventListener('click', deactivateLicense);
}

// ===== License =====

async function activateLicense() {
  const input = document.getElementById('license-input');
  const key = input.value.trim();
  if (!key) {
    showStatus('Please enter your license key.', 'err');
    return;
  }

  const btn = document.getElementById('btn-activate');
  btn.textContent = 'Checking…';
  btn.disabled = true;

  try {
    const result = await DualSubLicense.activate(key);
    if (result.activated) {
      input.value = '';
      showStatus('✅ Pro activated! All languages unlocked.', 'ok');
    } else {
      showStatus('❌ ' + (result.error || 'Activation failed.'), 'err');
    }
  } catch (err) {
    DualSubLogger.error('activate failed —', err);
    showStatus('❌ Activation failed. Please try again.', 'err');
  } finally {
    btn.textContent = 'Activate';
    btn.disabled = false;
    await render();
  }
}

async function deactivateLicense() {
  const btn = document.getElementById('btn-deactivate');
  btn.disabled = true;
  try {
    const result = await DualSubLicense.deactivate();
    if (!result.deactivated) {
      showStatus('❌ ' + (result.error || 'Could not remove the license.'), 'err');
      return;
    }
    // 選んでいた言語は残す（再購入したときにそのまま使える）。表示と翻訳は日本語に戻る
    showStatus('License removed from this browser.', 'ok');
  } catch (err) {
    DualSubLogger.error('deactivate failed —', err);
    showStatus('❌ Could not remove the license. Please try again.', 'err');
  } finally {
    btn.disabled = false;
    await render();
  }
}

// ===== UI update =====

function describeLicenseProblem(license) {
  if (license.reason === 'offline_too_long') {
    return 'Could not verify your license for more than 7 days. Connect to the internet and reopen this popup.';
  }
  if (license.reason === 'invalid') {
    if (['inactive', 'expired', 'disabled'].includes(license.keyStatus)) {
      return 'This license is no longer active (subscription ended or refunded). Renew to use Pro again.';
    }
    return 'This license key could not be verified: ' + (license.error || 'invalid key') + '.';
  }
  if (license.reason === 'legacy_migration_pending' && !license.isPro) {
    return 'Your previous license key could not be verified yet. It will be retried automatically.';
  }
  return '';
}

function maskKey(key) {
  if (!key) return '';
  return key.length <= 8 ? key : key.slice(0, 5) + '…' + key.slice(-4);
}

async function render() {
  const [license, data] = await Promise.all([
    DualSubLicense.getLicenseInfo(),
    chrome.storage.sync.get(['targetLang']),
  ]);
  const isPro = license.isPro;
  const hasKey = Boolean(license.licenseKey);

  // 言語（Free は日本語固定。選択は保存したまま表示だけ戻す）
  const langSelect = document.getElementById('lang-select');
  langSelect.value = isPro ? (data.targetLang || FREE_LANG) : FREE_LANG;
  langSelect.disabled = !isPro;
  document.getElementById('lang-pro-note').classList.toggle('hidden', isPro);

  // プランバッジ・購入導線
  const badge = document.getElementById('plan-badge');
  badge.textContent = isPro ? 'PRO' : 'Free';
  badge.className = 'badge ' + (isPro ? 'badge-pro' : 'badge-free');
  document.getElementById('upgrade-bar').classList.toggle('hidden', isPro);

  // 保存済みキー
  const savedRow = document.getElementById('key-saved-row');
  savedRow.classList.toggle('hidden', !hasKey);
  savedRow.classList.toggle('inactive', hasKey && !isPro);
  document.getElementById('key-saved-text').textContent = isPro ? '✅ Pro Active' : '⚠️ License inactive';
  document.getElementById('key-masked').textContent = maskKey(license.licenseKey);

  const notice = document.getElementById('license-notice');
  const problem = hasKey ? describeLicenseProblem(license) : '';
  notice.textContent = problem;
  notice.classList.toggle('hidden', !problem);

  // Pro でなければキー入力欄を出す（期限切れキーの差し替えも可能）
  document.getElementById('key-input-row').classList.toggle('hidden', isPro);
  document.getElementById('manage-link').classList.toggle('hidden', !hasKey || !DualSubLicense.getPortalUrl());
}

let statusTimer = null;
function showStatus(msg, type) {
  const el = document.getElementById('license-status');
  el.textContent = msg;
  el.className = 'status-msg status-' + type;
  clearTimeout(statusTimer);
  statusTimer = setTimeout(() => { el.textContent = ''; }, 5000);
}

// アクティブな YouTube 動画タブにメッセージを送る
function sendToActiveYouTubeTab(message) {
  chrome.tabs.query({ active: true, currentWindow: true }, tabs => {
    if (chrome.runtime.lastError) return;
    if (tabs[0]?.url?.includes('youtube.com/watch')) {
      chrome.tabs.sendMessage(tabs[0].id, message, () => {
        void chrome.runtime.lastError;
      });
    }
  });
}
