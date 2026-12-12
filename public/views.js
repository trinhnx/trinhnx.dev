(function () {
  var counter = document.querySelector('[data-view-count]');
  if (!counter) return;
  fetch('/api/track', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path: location.pathname }),
    keepalive: true,
  })
    .then(function (res) {
      return res.json();
    })
    .then(function (data) {
      if (typeof data.total === 'number') {
        counter.textContent = data.total.toLocaleString('en-US');
      }
    })
    .catch(function () {});
})();
