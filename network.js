// ONet network compatibility layer.
// HTTP requests to Supabase are proxied through the site's Vercel domain.
// Realtime WebSocket connections remain direct; regular polling is the fallback.
(() => {
  const SUPABASE_HOST = 'bshjphnzwyjywvbxiubl.supabase.co';
  const originalFetch = window.fetch.bind(window);
  let requestSequence = 0;
  const slowRequests = new Set();
  let dialog;
  let dismissed = false;

  function ensureDialog() {
    if (dialog || !document.body) return dialog;
    const style = document.createElement('style');
    style.textContent = `
      #onet-connection-overlay{position:fixed;inset:0;z-index:100000;display:flex;align-items:center;justify-content:center;padding:22px;background:rgba(12,16,24,.42);backdrop-filter:blur(7px);-webkit-backdrop-filter:blur(7px);opacity:0;visibility:hidden;transition:opacity .2s ease,visibility .2s ease}
      #onet-connection-overlay.is-visible{opacity:1;visibility:visible}
      #onet-connection-dialog{width:min(100%,340px);padding:25px 22px 19px;border:1px solid rgba(120,130,150,.2);border-radius:23px;background:var(--modal-bg,#fff);color:var(--text,#20232a);box-shadow:0 20px 65px rgba(0,0,0,.2);text-align:center;transform:translateY(8px) scale(.98);transition:transform .2s ease}
      #onet-connection-overlay.is-visible #onet-connection-dialog{transform:translateY(0) scale(1)}
      #onet-connection-dialog .onet-connection-symbol{width:48px;height:48px;margin:0 auto 13px;border-radius:16px;display:grid;place-items:center;background:var(--accent-light,#eef1ff);color:var(--accent,#6475d9);font-size:24px;font-weight:800}
      #onet-connection-dialog h2{margin:0 0 8px;font-size:18px;font-weight:800}
      #onet-connection-dialog p{margin:0;color:var(--muted,#777);font-size:14px;line-height:1.45}
      #onet-connection-dismiss{margin-top:19px;width:100%;min-height:44px;border:0;border-radius:13px;background:var(--accent,#6475d9);color:#fff;font-size:14px;font-weight:750}
    `;
    document.head.appendChild(style);
    dialog = document.createElement('div');
    dialog.id = 'onet-connection-overlay';
    dialog.setAttribute('role', 'alertdialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-labelledby', 'onet-connection-title');
    dialog.innerHTML = `
      <div id="onet-connection-dialog">
        <div class="onet-connection-symbol" aria-hidden="true">!</div>
        <h2 id="onet-connection-title">Проверьте соединение с интернетом</h2>
        <p>Не удаётся связаться с сервером. Проверьте подключение и попробуйте ещё раз.</p>
        <button id="onet-connection-dismiss" type="button">Понятно</button>
      </div>`;
    document.body.appendChild(dialog);
    dialog.querySelector('#onet-connection-dismiss').addEventListener('click', () => {
      dismissed = true;
      dialog.classList.remove('is-visible');
    });
    return dialog;
  }

  function showDialog() {
    ensureDialog()?.classList.add('is-visible');
  }

  function hideDialog() {
    dialog?.classList.remove('is-visible');
  }

  window.fetch = async function onetNetworkFetch(input, init) {
    let request;
    try {
      request = input instanceof Request ? new Request(input, init) : new Request(input, init);
    } catch (_) {
      return originalFetch(input, init);
    }

    const requestUrl = new URL(request.url, location.href);
    const isSupabaseRequest = requestUrl.hostname === SUPABASE_HOST ||
      (requestUrl.origin === location.origin && requestUrl.pathname.startsWith('/supabase/'));

    if (!isSupabaseRequest) return originalFetch(request);

    // Keep the original Supabase path, but send HTTP through the ONet domain.
    // Rebuild the request with a buffered body: passing a Request object as
    // RequestInit can fail on browsers that require duplex for stream bodies.
    if (requestUrl.hostname === SUPABASE_HOST) {
      const proxiedUrl = location.origin + '/supabase' + requestUrl.pathname + requestUrl.search;
      const method = request.method.toUpperCase();
      const body = method === 'GET' || method === 'HEAD'
        ? undefined
        : await request.clone().arrayBuffer();

      request = new Request(proxiedUrl, {
        method,
        headers: request.headers,
        body,
        credentials: request.credentials,
        signal: request.signal
      });
    }

    const requestId = ++requestSequence;
    const timer = setTimeout(() => {
      slowRequests.add(requestId);
      if (!dismissed) showDialog();
    }, 20000);

    try {
      return await originalFetch(request);
    } finally {
      clearTimeout(timer);
      slowRequests.delete(requestId);
      if (slowRequests.size === 0) {
        dismissed = false;
        hideDialog();
      }
    }
  };
})();
