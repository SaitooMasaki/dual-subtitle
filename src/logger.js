// 簡易ロガー（console を直接呼ばず、ここを経由する）
// DEBUG を true にすると info も出力する。
const DualSubLogger = (() => {
  const PREFIX = '[DualSubtitle]';
  const DEBUG = false;

  function format(args) {
    return [PREFIX, ...args.map((a) => (a instanceof Error ? a.message : a))];
  }

  return Object.freeze({
    info: (...args) => { if (DEBUG) console.info(...format(args)); },
    warn: (...args) => console.warn(...format(args)),
    error: (...args) => console.error(...format(args))
  });
})();
