// Runs in the page's own world so it can read the API responses X already fetches.
// No extra requests are made and no data leaves the page.
(() => {
  const counts = new Map(); // lowercase handle -> follower count
  const fmt = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });

  function collect(node) {
    if (!node || typeof node !== 'object') return;
    const handle = node.core?.screen_name ?? node.legacy?.screen_name ?? node.screen_name;
    const followers = node.relationship_counts?.followers
      ?? node.legacy?.followers_count ?? node.followers_count;
    if (typeof handle === 'string' && typeof followers === 'number') {
      counts.set(handle.toLowerCase(), followers);
    }
    for (const child of Object.values(node)) collect(child);
  }

  function ingest(data) {
    try {
      collect(typeof data === 'string' ? JSON.parse(data) : data);
      schedule();
    } catch { /* not JSON */ }
  }

  const isApi = url => String(url).includes('/graphql/') || String(url).includes('/i/api/');

  const open = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    if (isApi(url)) {
      this.addEventListener('load', () => {
        if (this.responseType === '' || this.responseType === 'text') ingest(this.responseText);
        else if (this.responseType === 'json') ingest(this.response);
      });
    }
    return open.call(this, method, url, ...rest);
  };

  const origFetch = window.fetch;
  window.fetch = async function (...args) {
    const res = await origFetch.apply(this, args);
    if (isApi(args[0]?.url ?? args[0])) res.clone().text().then(ingest, () => {});
    return res;
  };

  function render() {
    for (const block of document.querySelectorAll('[data-testid="User-Name"]')) {
      const at = [...block.querySelectorAll('span')]
        .find(s => /^@\w{1,15}$/.test(s.textContent.trim()));
      const followers = at && counts.get(at.textContent.trim().slice(1).toLowerCase());
      let badge = block.querySelector('.xfc-badge');
      if (followers === undefined) { badge?.remove(); continue; }
      if (!badge) {
        badge = document.createElement('span');
        badge.className = 'xfc-badge';
        badge.style.cssText = 'margin-left:4px;color:rgb(113,118,123);white-space:nowrap;flex-shrink:0;align-self:center;font:15px system-ui,sans-serif';
        (block.firstElementChild ?? block).appendChild(badge);
      }
      const text = `· ${fmt.format(followers)} followers`;
      // Only write on change, otherwise the observer would loop forever.
      if (badge.textContent !== text) badge.textContent = text;
    }
  }

  let queued = false;
  function schedule() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; render(); });
  }

  new MutationObserver(schedule).observe(document, { childList: true, subtree: true });
})();
