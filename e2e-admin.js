const puppeteer = require('/tmp/pptr/node_modules/puppeteer-core');

const BASE = process.env.BASE || 'http://127.0.0.1:18099/';
const CHROME = '/usr/local/bin/chromium';
const out = [];
function log(ok, name, extra) {
  out.push({ ok, name, extra: extra || '' });
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra ? ' :: ' + extra : ''));
}

(async () => {
  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: 'new',
    protocolTimeout: 240000,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--no-proxy-server', '--window-size=1280,900'],
    defaultViewport: { width: 1280, height: 900 }
  });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });

  // 1 未登录访问后台被拦
  await page.goto(BASE + '#/admin', { waitUntil: 'networkidle2' });
  await new Promise(r => setTimeout(r, 2500));
  let url = page.url();
  log(/admin\/login/.test(url), '未登录被拦回登录页', url.split('#')[1] || url);

  // 2 reader 登录被拒
  await page.goto(BASE + '#/admin/login', { waitUntil: 'networkidle2' });
  await new Promise(r => setTimeout(r, 1500));
  await page.type('[data-testid="admin-username"]', 'reader', { delay: 20 });
  await page.type('[data-testid="admin-password"]', 'Reader@123', { delay: 20 });
  await page.click('[data-testid="admin-login-btn"]');
  await new Promise(r => setTimeout(r, 2000));
  const denyText = await page.evaluate(() => document.body.innerText);
  log(/没有管理员权限|权限/.test(denyText), 'reader 登录被拒', denyText.replace(/\s+/g, ' ').slice(0, 60));

  // 3 admin 登录
  await page.evaluate(() => { document.querySelectorAll('input').forEach(i => i.value = ''); });
  await page.goto(BASE + '#/admin/login', { waitUntil: 'networkidle2' });
  await new Promise(r => setTimeout(r, 1200));
  await page.type('[data-testid="admin-username"]', 'admin', { delay: 20 });
  await page.type('[data-testid="admin-password"]', 'Admin@123', { delay: 20 });
  await page.click('[data-testid="admin-login-btn"]');
  await new Promise(r => setTimeout(r, 2500));
  let body = await page.evaluate(() => document.body.innerText);
  log(/书籍管理/.test(body), 'admin 登录成功', body.replace(/\s+/g, ' ').slice(0, 60));

  // 4 列表有 54 条
  const total = await page.evaluate(() => {
    const el = document.querySelector('.el-pagination__total');
    return el ? el.innerText : '';
  });
  log(/54/.test(total), '后台列表共 54 条', total);

  // 5 搜索
  await page.type('[data-testid="admin-search"]', 'Jane', { delay: 20 });
  await page.click('[data-testid="admin-search-btn"]');
  await new Promise(r => setTimeout(r, 1500));
  const rows = await page.$$eval('[data-testid="admin-table"] tbody tr', trs => trs.map(t => t.innerText));
  log(rows.length > 0 && rows.every(r => /Jane/.test(r)), '关键词搜索 Jane', rows.length + ' 行');

  // 6 新增
  await page.evaluate(() => {
    const i = document.querySelector('[data-testid="admin-search"]');
    if (i) { i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true })); }
  });
  await page.click('[data-testid="admin-search-btn"]');
  await new Promise(r => setTimeout(r, 1200));
  await page.click('[data-testid="admin-create"]');
  await new Promise(r => setTimeout(r, 1200));
  await page.type('[data-testid="book-title"]', '静态站验收样本', { delay: 15 });
  await page.type('[data-testid="book-author"]', '测试员', { delay: 15 });
  await page.type('[data-testid="book-category"]', '验收', { delay: 15 });
  await page.type('[data-testid="book-intro"]', '这是静态版后台新增用于验收的书。', { delay: 5 });
  await page.click('[data-testid="book-save"]');
  await new Promise(r => setTimeout(r, 2500));
  const bodyAfterAdd = await page.evaluate(() => document.body.innerText);
  log(/成功|已新增/.test(bodyAfterAdd), '新增弹窗提交成功提示', (bodyAfterAdd.match(/[^\n]*成功[^\n]*/) || [''])[0]);
  await page.evaluate(() => {
    const i = document.querySelector('[data-testid="admin-search"]');
    if (i) { i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true })); }
  });
  await page.type('[data-testid="admin-search"]', '静态站验收样本', { delay: 15 });
  await page.click('[data-testid="admin-search-btn"]');
  await new Promise(r => setTimeout(r, 2000));
  const afterAdd = await page.evaluate(() => document.querySelector('[data-testid="admin-table"]').innerText);
  log(/静态站验收样本/.test(afterAdd), '新增书籍成功并出现在列表', afterAdd.replace(/\s+/g, ' ').slice(0, 60));

  // 7 读者端能看到
  const p2 = await browser.newPage();
  await p2.setViewport({ width: 375, height: 812 });
  await p2.goto(BASE, { waitUntil: 'networkidle2' });
  await new Promise(r => setTimeout(r, 1500));
  await p2.type('input[placeholder*="搜索书名"]', '静态站验收样本', { delay: 20 });
  const btn = await p2.$$('button');
  for (const b of btn) {
    const t = await p2.evaluate(e => e.innerText.trim(), b);
    if (t === '搜索') { await b.click(); break; }
  }
  await new Promise(r => setTimeout(r, 1800));
  const shelf = await p2.evaluate(() => document.body.innerText);
  log(/静态站验收样本/.test(shelf), '读者端看到新增的书', shelf.replace(/\s+/g, ' ').slice(0, 50));

  // 8 删除该书
  await page.goto(BASE + '#/admin', { waitUntil: 'networkidle2' });
  await new Promise(r => setTimeout(r, 2000));
  await page.type('[data-testid="admin-search"]', '静态站验收样本', { delay: 20 });
  await page.click('[data-testid="admin-search-btn"]');
  await new Promise(r => setTimeout(r, 2000));
  const rowsBeforeDel = await page.evaluate(() => document.querySelector('[data-testid="admin-table"]').innerText);
  log(/静态站验收样本/.test(rowsBeforeDel), '删除前能搜到该书', rowsBeforeDel.replace(/\s+/g, ' ').slice(0, 50));

  await page.click('[data-testid^="del-"]');
  await new Promise(r => setTimeout(r, 1500));
  const confirmText = await page.evaluate(() => {
    const el = document.querySelector('.admin-confirm');
    return el ? el.innerText : '';
  });
  log(/删除/.test(confirmText), '出现二次确认', confirmText.replace(/\s+/g, ' ').slice(0, 60));

  const clicked = await page.evaluate(() => {
    const btns = Array.from(document.querySelectorAll('.admin-confirm button'));
    const t = btns.filter(b => /确定删除/.test(b.innerText));
    if (t.length) { t[0].click(); return true; }
    return false;
  });
  await new Promise(r => setTimeout(r, 2500));
  const afterDel = await page.evaluate(() => document.querySelector('[data-testid="admin-table"]').innerText);
  log(clicked && !/静态站验收样本/.test(afterDel), '删除后列表不再有该书', afterDel.replace(/\s+/g, ' ').slice(0, 40));

  // 9 读者端消失
  await p2.reload({ waitUntil: 'networkidle2' });
  await new Promise(r => setTimeout(r, 1500));
  const shelf2 = await p2.evaluate(() => document.body.innerText);
  log(!/静态站验收样本/.test(shelf2), '读者端已看不到被删的书', '');

  // 10 退出
  await page.goto(BASE + '#/admin', { waitUntil: 'networkidle2' });
  await new Promise(r => setTimeout(r, 1500));
  const logout = await page.$('[data-testid="admin-logout"]');
  if (logout) { await logout.click(); await new Promise(r => setTimeout(r, 1500)); }
  log(/admin\/login/.test(page.url()) || !!(await page.$('[data-testid="admin-login-btn"]')), '退出登录回到登录页', page.url().split('#')[1] || '');

  log(errors.filter(e => !/401|403/.test(e)).length === 0, '无异常 JS 报错', errors.slice(0, 2).join(' | '));

  await browser.close();
  const pass = out.filter(o => o.ok).length;
  console.log('\n总数 ' + out.length + ' 通过 ' + pass + ' 失败 ' + (out.length - pass));
  require('fs').writeFileSync('/tmp/static/e2e-admin-result.json', JSON.stringify(out, null, 2));
  process.exit(pass === out.length ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
