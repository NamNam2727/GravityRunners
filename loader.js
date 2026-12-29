// loader.js - GitHub Pages側に置く。index.htmlからはこのファイルだけを読む。
(function () {
  var baseURL = document.currentScript.src.replace(/[^/]*$/, '');
  window.__GR_BASE__ = baseURL;
  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = baseURL + src + '?v=' + Date.now();
      s.onload = resolve;
      s.onerror = function () { reject(new Error('Failed to load: ' + src)); };
      document.head.appendChild(s);
    });
  }
  loadScript('assets.js').then(function () { return loadScript('game.js'); }).then(function () {
    if (typeof window.startGame === 'function') window.startGame();
  }).catch(function (e) {
    console.error(e);
    var top = (window.innerHeight >= 812 ? 98 : 74) + 20;
    var app = document.getElementById('app');
    if (app) app.innerHTML = '<p style="color:#fff;text-align:center;margin-top:' + top + 'px;font-family:sans-serif">ゲームの読み込みに失敗しました。<br>通信環境を確認して、もう一度開いてみてください。</p>';
  });
})();
