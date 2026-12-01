'use strict';
/* Start-up: load data, restore the session, show the first page, lift the intro curtain. */
(async function () {
  const BK = window.BK, cur = document.getElementById('curtain');
  try {
    BK.badges();
    await Promise.all([BK.cat.load(), BK.loadMe(), BK.loadProducts()]);
    await BK.syncFromServer();
    await BK.route();
  } catch (e) {
    console.error(e);
    document.getElementById('view').innerHTML = '<section class="app"><div class="wrap"><h1>We hit a snag</h1><p class="sub">The catalogue data could not load. Please refresh the page.</p></div></section>';
  }
  await BK.wait(BK.RM ? 0 : 450);
  cur.className = 'reveal'; await BK.wait(BK.RM ? 0 : 750); cur.className = '';
})();
