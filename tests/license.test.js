'use strict';

// ライセンス処理（src/licensing/）の単体テスト
// chrome.storage.local / sync と fetch をモックし、通常スクリプトを vm で読み込む。
//   node --test tests/license.test.js

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const SCRIPTS = [
  'src/licensing/license-client.classic.js',
  'src/licensing/license-config.js',
  'src/licensing/license.js'
];

function createArea(initial) {
  const data = structuredClone(initial || {});
  return {
    data,
    async get(keys) {
      const ks = Array.isArray(keys) ? keys : typeof keys === 'string' ? [keys] : Object.keys(keys || data);
      const out = {};
      for (const k of ks) if (k in data) out[k] = structuredClone(data[k]);
      return out;
    },
    async set(items) {
      Object.assign(data, structuredClone(items));
    },
    async remove(keys) {
      for (const k of Array.isArray(keys) ? keys : [keys]) delete data[k];
    }
  };
}

/** モック付きの実行環境を作る。apiHandler(action, params) が { status, body } か 'network' を返す */
function createEnv({ local, sync } = {}, apiHandler = () => 'network') {
  const localArea = createArea(local);
  const syncArea = createArea(sync);
  const calls = [];

  async function fetchImpl(url, opts) {
    const action = url.split('/').pop();
    const params = JSON.parse(opts.body);
    calls.push({ url, action, params });
    const result = await apiHandler(action, params);
    if (result === 'network') throw new Error('network down');
    return { status: result.status || 200, json: async () => result.body };
  }

  const context = vm.createContext({
    chrome: { storage: { local: localArea, sync: syncArea, onChanged: { addListener() {}, removeListener() {} } } },
    fetch: fetchImpl,
    crypto: globalThis.crypto,
    AbortController,
    setTimeout,
    clearTimeout
  });
  context.globalThis = context;
  for (const file of SCRIPTS) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, file), 'utf8'), context, { filename: file });
  }
  return { context, local: localArea.data, sync: syncArea.data, calls, license: context.DualSubLicense };
}

function okBody(product = 'dualsubtitle', extra = {}) {
  return {
    activated: true,
    valid: true,
    license_key: { status: 'active', key: 'K' },
    instance: { id: 'inst-1' },
    meta: { product, plan: 'pro', type: 'subscription' },
    ...extra
  };
}

test('config は dualsubtitle / license-api の接続先 / Stripe のポータルを持つ', () => {
  const { context } = createEnv();
  const cfg = context.DUALSUB_LICENSE_CONFIG;
  assert.equal(cfg.product, 'dualsubtitle');
  assert.match(cfg.apiBase, /^https:\/\/license-api(-sandbox)?\.m-masaki-sm\.workers\.dev$/);
  assert.ok(cfg.portalUrl.startsWith('https://billing.stripe.com/'));
  assert.ok(cfg.env === 'sandbox' || cfg.env === 'production');
});

test('キーなし → Free、通信しない', async () => {
  const env = createEnv({}, () => assert.fail('通信してはいけない'));
  const status = await env.license.revalidateIfNeeded(true);
  assert.equal(status.isPro, false);
  assert.equal(env.calls.length, 0);
});

test('sync に保存された旧 LS キーを自動移行し、旧キーを消す（他の設定は残す）', async () => {
  const env = createEnv(
    { sync: { licenseKey: ' LS-OLD-KEY ', licenseStatus: 'pro', licenseCache: { key: 'LS-OLD-KEY', status: 'pro' }, targetLang: 'en', enabled: true } },
    (action) => {
      assert.equal(action, 'activate');
      return { body: okBody() };
    }
  );
  const status = await env.license.revalidateIfNeeded(false);
  assert.equal(status.isPro, true);
  assert.equal(env.calls[0].params.license_key, 'LS-OLD-KEY');
  assert.match(env.calls[0].params.instance_name, /^dualsubtitle-/);
  assert.equal(env.sync.licenseKey, undefined);
  assert.equal(env.sync.licenseStatus, undefined);
  assert.equal(env.sync.licenseCache, undefined);
  assert.equal(env.sync.targetLang, 'en');
  assert.equal(env.sync.enabled, true);
  assert.equal(env.local.license_v2.instance_id, 'inst-1');
  assert.equal((await env.license.getLicenseInfo()).reason, 'valid');
});

test('旧キーの移行に失敗しても移行期間中は Pro を維持し、旧キーは残す', async () => {
  const env = createEnv({ sync: { licenseKey: 'LS-OLD-KEY', licenseStatus: 'pro' } }, () => 'network');
  const status = await env.license.revalidateIfNeeded(false);
  assert.equal(status.isPro, true);
  assert.equal(status.reason, 'legacy_migration_pending');
  assert.equal(env.sync.licenseKey, 'LS-OLD-KEY');
  // 次回の再検証で移行できれば通常の Pro になる
});

test('移行失敗のあと、次回の再検証で移行が完了する', async () => {
  let online = false;
  const env = createEnv({ sync: { licenseKey: 'LS-OLD-KEY', licenseStatus: 'pro' } }, () => (online ? { body: okBody() } : 'network'));
  assert.equal((await env.license.revalidateIfNeeded(false)).reason, 'legacy_migration_pending');
  online = true;
  const status = await env.license.revalidateIfNeeded(false);
  assert.equal(status.reason, 'valid');
  assert.equal(env.sync.licenseKey, undefined);
});

test('licenseStatus が無くても licenseCache.status が pro なら Pro 扱いで移行待ち', async () => {
  const env = createEnv({ sync: { licenseKey: 'LS-OLD-KEY', licenseCache: { status: 'pro' } } }, () => 'network');
  assert.equal((await env.license.revalidateIfNeeded(false)).isPro, true);
});

test('旧キーが Free（invalid）なら移行失敗時も Free', async () => {
  const env = createEnv({ sync: { licenseKey: 'LS-OLD-KEY', licenseStatus: 'invalid' } }, () => ({
    status: 404,
    body: { activated: false, error: 'license_key_not_found' }
  }));
  const status = await env.license.revalidateIfNeeded(false);
  assert.equal(status.isPro, false);
});

test('別商品のキーは拒否し、消費した instance を解除する', async () => {
  const env = createEnv({}, (action) => {
    if (action === 'activate') return { body: okBody('toneshift') };
    if (action === 'deactivate') return { body: { deactivated: true } };
    return assert.fail(`想定外: ${action}`);
  });
  const result = await env.license.activate('TSHIFT-XXXX');
  assert.equal(result.activated, false);
  assert.match(result.error, /different product/);
  assert.deepEqual(env.calls.map((c) => c.action), ['activate', 'deactivate']);
  assert.equal((await env.license.getStatus()).isPro, false);
});

test('activate → Pro、valid:false（解約）で即 Free', async () => {
  let valid = true;
  const env = createEnv({}, (action) => {
    if (action === 'activate') return { body: okBody() };
    if (action === 'validate') {
      return valid
        ? { body: okBody() }
        : { body: { valid: false, error: 'license_inactive', license_key: { status: 'inactive' }, meta: { product: 'dualsubtitle' } } };
    }
    return assert.fail(`想定外: ${action}`);
  });
  assert.equal((await env.license.activate('DSUB-AAAA')).activated, true);
  assert.equal((await env.license.getStatus()).isPro, true);
  valid = false;
  const status = await env.license.revalidateIfNeeded(true);
  assert.equal(status.isPro, false);
  const info = await env.license.getLicenseInfo();
  assert.equal(info.reason, 'invalid');
  assert.equal(info.keyStatus, 'inactive');
});

test('24 時間以内は再検証しない', async () => {
  const env = createEnv({}, (action) => (action === 'activate' ? { body: okBody() } : assert.fail(`想定外: ${action}`)));
  await env.license.activate('DSUB-AAAA');
  const status = await env.license.revalidateIfNeeded(false);
  assert.equal(status.isPro, true);
  assert.equal(env.calls.length, 1);
});

test('通信失敗は 7 日以内なら Pro 維持、超えたら Free', async () => {
  const DAY = 24 * 60 * 60 * 1000;
  const env = createEnv({}, () => ({ body: okBody() }));
  await env.license.activate('DSUB-AAAA');
  const state = env.local.license_v2;
  const computeStatus = env.context.LicenseClient.computeStatus;
  assert.equal(computeStatus(state, state.last_success_at + 6 * DAY).isPro, true);
  assert.equal(computeStatus(state, state.last_success_at + 8 * DAY).isPro, false);
});

test('deactivate で状態を消して Free に戻る', async () => {
  const env = createEnv({}, (action) => {
    if (action === 'activate') return { body: okBody() };
    if (action === 'deactivate') return { body: { deactivated: true } };
    return assert.fail(`想定外: ${action}`);
  });
  await env.license.activate('DSUB-AAAA');
  const result = await env.license.deactivate();
  assert.equal(result.deactivated, true);
  assert.equal(env.local.license_v2, undefined);
  assert.equal((await env.license.getStatus()).isPro, false);
});

test('manifest: LS の権限が無く、alarms があり、content script に共通モジュールが入っている', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));
  assert.ok(!manifest.host_permissions.some((h) => h.includes('lemonsqueezy')));
  assert.ok(manifest.permissions.includes('alarms'));
  assert.deepEqual(manifest.content_scripts[0].js, ['src/licensing/license-client.classic.js', 'src/content.js']);
  for (const f of manifest.content_scripts[0].js) assert.ok(fs.existsSync(path.join(ROOT, f)), f);
  const bg = fs.readFileSync(path.join(ROOT, 'src/background.js'), 'utf8');
  for (const m of bg.matchAll(/'([\w/.-]+\.js)'/g)) {
    assert.ok(fs.existsSync(path.join(ROOT, 'src', m[1])), `importScripts: ${m[1]}`);
  }
});
