// ライセンスの接続先と購入 URL の設定（ここ 1 か所にまとめる）
//
// リリース前に LICENSE_ENV を 'production' にすること。
// 「REPLACE_」で始まる値は、Stripe の Payment Link 作成後に差し替える。
// 通常スクリプト（Service Worker の importScripts / ページの <script>）として読み込む。

(function () {
  const LICENSE_ENV = 'sandbox';

  const ENVIRONMENTS = {
    sandbox: {
      apiBase: 'https://license-api-sandbox.m-masaki-sm.workers.dev',
      checkoutUrls: {
        pro: 'REPLACE_SANDBOX_CHECKOUT_URL_DUALSUBTITLE_PRO'
      },
      portalUrl: 'https://billing.stripe.com/p/login/test_8x27sM2bB29wdCjfsses000'
    },
    production: {
      apiBase: 'https://license-api.m-masaki-sm.workers.dev',
      checkoutUrls: {
        pro: 'REPLACE_PRODUCTION_CHECKOUT_URL_DUALSUBTITLE_PRO'
      },
      portalUrl: 'https://billing.stripe.com/p/login/8x2fZheRP2ZM1th23YeIw00'
    }
  };

  globalThis.DUALSUB_LICENSE_CONFIG = Object.freeze({
    env: LICENSE_ENV,
    product: 'dualsubtitle',
    instancePrefix: 'dualsubtitle',
    ...ENVIRONMENTS[LICENSE_ENV]
  });
})();
