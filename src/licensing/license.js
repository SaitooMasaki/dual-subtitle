// DualSubtitle のライセンス処理（共通モジュール license-client.classic.js の薄いラッパー）
//
// 判定ロジックはすべて license-client.classic.js にあり、状態は chrome.storage.local の license_v2 だけで管理する。
// Lemon Squeezy 時代のキー（chrome.storage.sync の licenseKey / licenseStatus / licenseCache）は
// legacy として自動移行する。
// 読み込み順: license-client.classic.js → license-config.js → このファイル

(function () {
  if (typeof LicenseClient === 'undefined' || typeof DUALSUB_LICENSE_CONFIG === 'undefined') {
    throw new Error('DualSubLicense: license-client.classic.js と license-config.js を先に読み込んでください');
  }

  // LS 時代に chrome.storage.sync に保存していたキー
  const LEGACY_SYNC_KEYS = ['licenseKey', 'licenseStatus', 'licenseCache'];

  const legacy = {
    async read() {
      const data = await chrome.storage.sync.get(LEGACY_SYNC_KEYS);
      const key = typeof data.licenseKey === 'string' ? data.licenseKey.trim() : '';
      if (!key) return null;
      const cacheStatus = data.licenseCache && data.licenseCache.status;
      return { key, wasPro: data.licenseStatus === 'pro' || cacheStatus === 'pro', plan: 'pro' };
    },
    async clear() {
      await chrome.storage.sync.remove(LEGACY_SYNC_KEYS);
    }
  };

  const client = LicenseClient.createLicenseClient({ ...DUALSUB_LICENSE_CONFIG, legacy });

  /** 画面表示用の状態（通信しない） */
  async function getLicenseInfo() {
    const state = await client.getState();
    const status = LicenseClient.computeStatus(state);
    return {
      licenseKey: (state && state.key) || '',
      isPro: status.isPro,
      plan: status.plan,
      reason: status.reason,
      keyStatus: (state && state.status) || null,
      lastCheckedAt: (state && state.checked_at) || 0,
      error: (state && state.error) || null
    };
  }

  globalThis.DualSubLicense = Object.freeze({
    getLicenseInfo,
    getStatus: () => client.getStatus(),
    activate: (key) => client.activate(key),
    validate: () => client.validate(),
    deactivate: () => client.deactivate(),
    revalidateIfNeeded: (force = false) => client.revalidateIfNeeded({ force }),
    getCheckoutUrl: (plan) => client.getCheckoutUrl(plan),
    getPortalUrl: () => client.getPortalUrl(),
    onChange: (callback) => client.onChange(callback)
  });
})();
