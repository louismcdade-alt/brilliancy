// Brilliancy's wrapper around the Stockfish worker. Not part of Stockfish.
//
// Stockfish downloads its ~40 MB network from inside this worker, with no way
// to report progress out of it, so on a first visit a scan used to sit on a
// spinner for as long as that takes. This file watches the engine's own request
// for the net and posts its progress to the page, then loads Stockfish exactly
// as before. Watching the real request, rather than fetching the file again from
// the page, matters: a second fetch only reuses the first through the HTTP
// cache, and a private window's memory cache won't hold a 40 MB entry, so those
// visitors would download it twice.
//
// The filename carries a version because /engine/* is served immutable for a
// year: change this file and you must rename it (and ENGINE_URL in
// src/engine/engine.ts), or returning visitors keep the old copy.
(function () {
  var open = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (method, url) {
    if (/\.nnue(\?|$)/.test(String(url))) {
      this.addEventListener("progress", function (e) {
        self.postMessage({ type: "net-progress", loaded: e.loaded, total: e.lengthComputable ? e.total : 0 });
      });
    }
    return open.apply(this, arguments);
  };
})();
importScripts("stockfish-nnue-16-single.js");
