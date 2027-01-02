// The service worker caches the app once it has been opened on the device (WCW-225) and answers
// APP_OPENED when every page and file of the app is in its cache: true, or false when a download
// failed. null: no answer within `ms`.
module.exports.appCached = (p, ms = 30000) =>
  p.evaluate((ms) => new Promise((res) => {
    setTimeout(() => res(null), ms);
    navigator.serviceWorker.ready.then((reg) => {
      const ch = new MessageChannel();
      ch.port1.onmessage = (e) => res(e.data);
      reg.active.postMessage({ type: 'APP_OPENED' }, [ch.port2]);
    });
  }), ms);
