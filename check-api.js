const puppeteer = require('/tmp/pptr/node_modules/puppeteer-core');
(async () => {
  const b = await puppeteer.launch({executablePath:'/usr/local/bin/chromium',headless:'new',protocolTimeout:120000,
    args:['--no-sandbox','--disable-dev-shm-usage','--no-proxy-server']});
  const p = await b.newPage();
  await p.goto('http://127.0.0.1:18099/', {waitUntil:'networkidle2'});
  const r = await p.evaluate(async () => {
    const call = (method, url, body) => new Promise(res => {
      const x = new XMLHttpRequest();
      x.open(method, url);
      x.setRequestHeader('content-type','application/json');
      x.onloadend = () => res({status:x.status, body:x.responseText});
      x.send(body ? JSON.stringify(body) : null);
    });
    const out = {};
    out.loginBad = await call('POST','/api/v1/auth/login',{username:'admin',password:'wrong'});
    out.login = await call('POST','/api/v1/auth/login',{username:'admin',password:'Admin@123'});
    out.list0 = await call('GET','/api/v1/admin/books?page=1&size=10');
    out.add = await call('POST','/api/v1/admin/books',{title:'接口验收样本',author:'测试',category:'验收',intro:'x'});
    const id = JSON.parse(out.add.body).data.id;
    out.edit = await call('PUT','/api/v1/admin/books/'+id,{title:'接口验收样本-改名'});
    out.list1 = await call('GET','/api/v1/admin/books?page=1&size=200');
    out.del = await call('DELETE','/api/v1/admin/books/'+id);
    out.list2 = await call('GET','/api/v1/admin/books?page=1&size=200');
    out.pub = await call('GET','/api/v1/books?page=1&size=200');
    out.logout = await call('POST','/api/v1/auth/logout');
    out.afterLogout = await call('GET','/api/v1/admin/books?page=1&size=10');
    // 精简
    const num = s => JSON.parse(s).data && JSON.parse(s).data.list ? JSON.parse(s).data.list.length : null;
    return {
      loginBad: JSON.parse(out.loginBad.body).code,
      loginOk: JSON.parse(out.login.body).code,
      total0: JSON.parse(out.list0.body).data.total,
      addOk: JSON.parse(out.add.body).code,
      editTitle: JSON.parse(out.edit.body).data.title,
      total1: JSON.parse(out.list1.body).data.total,
      delChapters: JSON.parse(out.del.body).data.deletedChapters,
      total2: JSON.parse(out.list2.body).data.total,
      pubTotal: JSON.parse(out.pub.body).data.total,
      logout: JSON.parse(out.logout.body).code,
      afterLogout: JSON.parse(out.afterLogout.body).code
    };
  });
  console.log(JSON.stringify(r,null,2));
  await b.close();
})();
