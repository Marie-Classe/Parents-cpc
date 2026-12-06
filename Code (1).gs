/**
 * LECTEUR DE DOCUMENT A4 — une page à la fois
 * Lit un Google Doc et l'affiche page par page (téléphone + ordinateur).
 *
 * MISE EN PLACE
 * 1. Collez ce fichier dans un nouveau projet Apps Script (script.google.com).
 * 2. Remplacez DOC_ID ci-dessous par l'identifiant de votre Google Doc
 *    (la partie entre /d/ et /edit dans l'adresse du document).
 * 3. Déployer > Nouveau déploiement > Application Web
 *      Exécuter en tant que : Moi
 *      Qui a accès : selon votre choix (Moi seulement, ou toute personne ayant le lien)
 * 4. Autorisez l'accès à Drive au premier lancement, puis ouvrez l'URL de l'application.
 *
 * Astuce : dans le Doc, Fichier > Configuration de la page > A4.
 * Après modification du Doc, le bouton ↻ de l'application recharge la dernière version.
 */

var DOC_ID = '1b9eZNFb9RCHUMCuhjr9-aUPv0sAmUiP6wlG0fKoZvmw';

function doGet() {
  return HtmlService.createHtmlOutput(PAGE)
    .setTitle('Lecteur de document')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/** Appelée par la page : renvoie le Doc exporté en PDF (base64). */
function getDocument() {
  var file = DriveApp.getFileById(DOC_ID);
  var pdf = file.getAs(MimeType.PDF);
  return {
    title: file.getName(),
    updated: file.getLastUpdated().getTime(),
    pdf: Utilities.base64Encode(pdf.getBytes())
  };
}

var PAGE = `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="utf-8">
<style>
  html,body{height:100%;margin:0;background:#2b2f36;color:#e5e7eb;
    font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
  #app{display:flex;flex-direction:column;height:100vh;height:100dvh;position:relative}
  header,footer{flex:none;display:flex;align-items:center;gap:8px;padding:8px 10px;background:#1f2329}
  #title{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;
    font-size:15px;font-weight:600}
  button{font:inherit;color:inherit;background:#3a4049;border:0;border-radius:10px;
    min-width:44px;height:44px;font-size:22px;cursor:pointer;-webkit-tap-highlight-color:transparent}
  button:hover:not(:disabled){background:#4a515c}
  button:disabled{opacity:.3;cursor:default}
  #zlabel{font-size:13px;min-width:60px}
  #reload{font-size:20px}
  #stage{flex:1;overflow:auto;display:flex;padding:12px;box-sizing:border-box;
    -webkit-overflow-scrolling:touch;overscroll-behavior:contain}
  #wrap{margin:auto;flex:none;background:#fff;box-shadow:0 4px 24px rgba(0,0,0,.5);line-height:0}
  #wrap canvas{display:block}
  #rng{flex:1;min-width:0;height:44px;margin:0}
  #num{font-size:14px;min-width:68px;text-align:center;font-variant-numeric:tabular-nums}
  #prev,#next{min-width:52px;font-size:28px}
  #msg{position:absolute;left:0;right:0;top:0;bottom:0;display:flex;align-items:center;
    justify-content:center;text-align:center;padding:24px;background:#2b2f36;font-size:16px;z-index:5}
  #msg.hide{display:none}
</style>
<script src="https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js"></script>
</head>
<body>
<div id="app">
  <header>
    <div id="title">Document</div>
    <button id="zout" title="Réduire">−</button>
    <button id="zlabel" title="Ajuster à l’écran">Page</button>
    <button id="zin" title="Agrandir">+</button>
    <button id="reload" title="Recharger le document">↻</button>
  </header>
  <div id="stage"><div id="wrap"></div></div>
  <footer>
    <button id="prev" title="Page précédente">‹</button>
    <input id="rng" type="range" min="1" max="1" value="1">
    <span id="num">– / –</span>
    <button id="next" title="Page suivante">›</button>
  </footer>
  <div id="msg">Chargement du document…</div>
</div>

<script>
var BASE = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/';
var ZOOMS = [1, 1.25, 1.5, 2, 2.5, 3];
var pdf = null, total = 0, pageNum = 1, zi = 0, token = 0, workerReady = false;
var $ = function (id) { return document.getElementById(id); };
var stage = $('stage'), wrap = $('wrap');

function say(t) { $('msg').textContent = t; $('msg').className = ''; }
function hideMsg() { $('msg').className = 'hide'; }

function b64ToBytes(b) {
  var s = atob(b), n = s.length, a = new Uint8Array(n);
  for (var i = 0; i < n; i++) a[i] = s.charCodeAt(i);
  return a;
}

function setupWorker() {
  if (workerReady) return Promise.resolve();
  return fetch(BASE + 'pdf.worker.min.js')
    .then(function (r) { return r.text(); })
    .then(function (t) {
      pdfjsLib.GlobalWorkerOptions.workerSrc =
        URL.createObjectURL(new Blob([t], { type: 'text/javascript' }));
    })
    .catch(function () {
      pdfjsLib.GlobalWorkerOptions.workerSrc = BASE + 'pdf.worker.min.js';
    })
    .then(function () { workerReady = true; });
}

function fetchDoc() {
  return new Promise(function (ok, ko) {
    google.script.run.withSuccessHandler(ok).withFailureHandler(ko).getDocument();
  });
}

function savedPage() {
  try { return parseInt(localStorage.getItem('lecteur_page'), 10) || 1; } catch (e) { return 1; }
}
function savePage() {
  try { localStorage.setItem('lecteur_page', String(pageNum)); } catch (e) {}
}

function load(keepPage) {
  say('Chargement du document…');
  return Promise.all([setupWorker(), fetchDoc()])
    .then(function (r) {
      var d = r[1];
      $('title').textContent = d.title;
      document.title = d.title;
      return pdfjsLib.getDocument({ data: b64ToBytes(d.pdf) }).promise;
    })
    .then(function (doc) {
      pdf = doc;
      total = doc.numPages;
      $('rng').max = total;
      var start = keepPage ? pageNum : savedPage();
      start = Math.min(Math.max(start, 1), total);
      hideMsg();
      return show(start, true);
    })
    .catch(function (e) {
      say('Impossible de charger le document. ' + (e && e.message ? e.message : e) +
          ' Vérifiez l’identifiant du document et les autorisations.');
    });
}

function updateUI() {
  $('num').textContent = pageNum + ' / ' + total;
  $('rng').value = pageNum;
  $('prev').disabled = pageNum <= 1;
  $('next').disabled = pageNum >= total;
  $('zlabel').textContent = zi === 0 ? 'Page' : Math.round(ZOOMS[zi] * 100) + '%';
  $('zout').disabled = zi === 0;
  $('zin').disabled = zi === ZOOMS.length - 1;
}

function show(n, resetScroll) {
  var my = ++token;
  pageNum = n;
  updateUI();
  savePage();
  return pdf.getPage(n).then(function (page) {
    if (my !== token) return;
    var base = page.getViewport({ scale: 1 });
    var cw = Math.max(stage.clientWidth - 24, 50);
    var ch = Math.max(stage.clientHeight - 24, 50);
    var fit = Math.min(cw / base.width, ch / base.height);
    var css = fit * ZOOMS[zi];
    var out = css * Math.min(window.devicePixelRatio || 1, 3);
    var px = base.width * out * base.height * out;
    if (px > 12000000) out *= Math.sqrt(12000000 / px);
    var vp = page.getViewport({ scale: out });
    var cv = document.createElement('canvas');
    cv.width = Math.floor(vp.width);
    cv.height = Math.floor(vp.height);
    var cssW = Math.floor(base.width * css), cssH = Math.floor(base.height * css);
    cv.style.width = cssW + 'px';
    cv.style.height = cssH + 'px';
    var rx = (stage.scrollLeft + stage.clientWidth / 2) / Math.max(stage.scrollWidth, 1);
    var ry = (stage.scrollTop + stage.clientHeight / 2) / Math.max(stage.scrollHeight, 1);
    return page.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise.then(function () {
      if (my !== token) return;
      wrap.style.width = cssW + 'px';
      wrap.style.height = cssH + 'px';
      wrap.innerHTML = '';
      wrap.appendChild(cv);
      if (resetScroll) {
        stage.scrollTop = 0;
        stage.scrollLeft = 0;
      } else {
        stage.scrollLeft = rx * stage.scrollWidth - stage.clientWidth / 2;
        stage.scrollTop = ry * stage.scrollHeight - stage.clientHeight / 2;
      }
    });
  }).catch(function (e) {
    if (e && e.name === 'RenderingCancelledException') return;
    say('Erreur d’affichage : ' + (e && e.message ? e.message : e));
  });
}

function go(delta) {
  if (!pdf) return;
  var n = pageNum + delta;
  if (n < 1 || n > total) return;
  show(n, true);
}
function setZoom(i) {
  if (!pdf) return;
  zi = Math.min(Math.max(i, 0), ZOOMS.length - 1);
  updateUI();
  show(pageNum, false);
}

$('prev').onclick = function () { go(-1); };
$('next').onclick = function () { go(1); };
$('zin').onclick = function () { setZoom(zi + 1); };
$('zout').onclick = function () { setZoom(zi - 1); };
$('zlabel').onclick = function () { setZoom(0); };
$('reload').onclick = function () { load(true); };
$('rng').oninput = function () { $('num').textContent = this.value + ' / ' + total; };
$('rng').onchange = function () { if (pdf) show(parseInt(this.value, 10), true); };

document.addEventListener('keydown', function (e) {
  if (!pdf || e.target === $('rng')) return;
  var k = e.key;
  if (k === 'PageDown' || (k === 'ArrowRight' && zi === 0)) { go(1); e.preventDefault(); }
  else if (k === 'PageUp' || (k === 'ArrowLeft' && zi === 0)) { go(-1); e.preventDefault(); }
  else if (k === 'Home') { show(1, true); e.preventDefault(); }
  else if (k === 'End') { show(total, true); e.preventDefault(); }
  else if (k === '+' || k === '=') setZoom(zi + 1);
  else if (k === '-') setZoom(zi - 1);
  else if (k === '0') setZoom(0);
});

// Balayage gauche/droite (quand la page est ajustée) et double-tap pour zoomer
var t0 = null, lastTap = 0;
stage.addEventListener('touchstart', function (e) {
  if (e.touches.length !== 1) { t0 = null; return; }
  t0 = { x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now() };
}, { passive: true });
stage.addEventListener('touchend', function (e) {
  if (!t0 || !e.changedTouches.length) return;
  var dx = e.changedTouches[0].clientX - t0.x;
  var dy = e.changedTouches[0].clientY - t0.y;
  var now = Date.now();
  if (zi === 0 && Math.abs(dx) > 60 && Math.abs(dy) < 50 && now - t0.t < 600) {
    go(dx < 0 ? 1 : -1);
  } else if (Math.abs(dx) < 10 && Math.abs(dy) < 10) {
    if (now - lastTap < 300) { setZoom(zi === 0 ? 3 : 0); lastTap = 0; }
    else lastTap = now;
  }
  t0 = null;
}, { passive: true });

var rt = null;
window.addEventListener('resize', function () {
  clearTimeout(rt);
  rt = setTimeout(function () { if (pdf) show(pageNum, false); }, 200);
});

load(false);
</script>
</body>
</html>`;
