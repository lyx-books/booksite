/* 静态版数据层：把原来的 /api/v1 请求在本机用 JSON 文件应答。
   这样整套前端不用改一行，GitHub Pages 这种纯静态托管也能跑。
   后台管理（/api/v1/admin/*）用浏览器本地存储模拟：改动立刻在同一个浏览器里生效。 */
(function () {
  var BASE_PATH = (function () {
    var p = location.pathname;
    var i = p.lastIndexOf("/");
    return p.slice(0, i + 1);
  })();

  var OV_KEY = "booksite_overlay_v1";
  var SESSION_KEY = "booksite_session_v1";
  var metaCache = null;

  function readOverlay() {
    try {
      var o = JSON.parse(localStorage.getItem(OV_KEY) || "{}");
      o.added = o.added || {};
      o.edited = o.edited || {};
      o.deleted = o.deleted || [];
      o.seq = o.seq || 1000;
      return o;
    } catch (e) {
      return { added: {}, edited: {}, deleted: [], seq: 1000 };
    }
  }
  function writeOverlay(o) {
    localStorage.setItem(OV_KEY, JSON.stringify(o));
  }
  function readSession() {
    try { return JSON.parse(localStorage.getItem(SESSION_KEY) || "null"); } catch (e) { return null; }
  }

  function getMeta() {
    if (!metaCache) {
      metaCache = fetch(BASE_PATH + "api/books.json").then(function (r) { return r.json(); });
    }
    return metaCache;
  }

  // 合并本地改动后的完整书目
  function mergedBooks() {
    return getMeta().then(function (base) {
      var ov = readOverlay();
      var out = base.filter(function (b) { return ov.deleted.indexOf(b.id) < 0; })
        .map(function (b) {
          var e = ov.edited[b.id];
          return e ? Object.assign({}, b, e) : b;
        });
      Object.keys(ov.added).forEach(function (k) {
        out.push(ov.added[k]);
      });
      out.sort(function (a, b) { return a.id - b.id; });
      return out;
    });
  }

  function ok(data) { return JSON.stringify({ code: 0, message: "success", data: data }); }
  function fail(msg, code) { return JSON.stringify({ code: code || 400, message: msg || "error", data: null }); }

  function handle(url, method, body) {
    var u = String(url || "");
    var qi = u.indexOf("/api/v1");
    var path = qi >= 0 ? u.slice(qi + 7) : u;
    var qs = "";
    var h = path.indexOf("?");
    if (h >= 0) { qs = path.slice(h + 1); path = path.slice(0, h); }
    var query = {};
    qs.split("&").forEach(function (kv) {
      if (!kv) return;
      var a = kv.split("=");
      query[decodeURIComponent(a[0])] = decodeURIComponent((a[1] || "").replace(/\+/g, " "));
    });

    var payload = null;
    if (body) { try { payload = JSON.parse(body); } catch (e) { payload = null; } }

    // ---------- 登录 ----------
    if (/^\/auth\/login\/?$/.test(path)) {
      var u1 = (payload && payload.username || "").trim();
      var p1 = (payload && payload.password || "");
      if (!u1 || !p1) return Promise.resolve(fail("用户名和口令都不能为空"));
      var who = null;
      if (u1 === "admin" && p1 === "Admin@123") who = { id: 1, username: "admin", role: "admin" };
      else if (u1 === "reader" && p1 === "Reader@123") who = { id: 2, username: "reader", role: "user" };
      if (!who) return Promise.resolve(fail("用户名或口令不正确", 401));
      localStorage.setItem(SESSION_KEY, JSON.stringify(who));
      return Promise.resolve(ok(who));
    }
    if (/^\/auth\/logout\/?$/.test(path)) {
      localStorage.removeItem(SESSION_KEY);
      return Promise.resolve(ok(null));
    }
    if (/^\/auth\/me\/?$/.test(path)) {
      var s = readSession();
      return Promise.resolve(s ? ok(s) : fail("未登录", 401));
    }

    // ---------- 后台 ----------
    if (/^\/admin\/books/.test(path)) {
      var sess = readSession();
      if (!sess) return Promise.resolve(fail("未登录", 401));
      if (sess.role !== "admin") return Promise.resolve(fail("当前账号没有管理员权限", 403));

      var m1 = path.match(/^\/admin\/books\/(\d+)\/?$/);

      // 新增
      if (/^\/admin\/books\/?$/.test(path) && method === "POST") {
        return mergedBooks().then(function (list) {
          var ov = readOverlay();
          ov.seq = (ov.seq || 1000) + 1;
          var nb = {
            id: ov.seq,
            title: (payload.title || "").trim(),
            author: (payload.author || "").trim(),
            category: (payload.category || "").trim(),
            intro: (payload.intro || "").trim(),
            coverUrl: (payload.coverUrl || "").trim() || "covers/1342.jpg",
            chapterCount: 0
          };
          if (!nb.title || !nb.author) return fail("书名和作者都不能为空");
          ov.added[nb.id] = nb;
          writeOverlay(ov);
          return ok(nb);
        });
      }

      // 修改
      if (m1 && method === "PUT") {
        return mergedBooks().then(function (list) {
          var id = parseInt(m1[1], 10);
          var ov = readOverlay();
          var cur = ov.added[id] || list.filter(function (b) { return b.id === id; })[0];
          if (!cur) return fail("书籍不存在", 404);
          var patch = {
            title: (payload.title || cur.title).trim(),
            author: (payload.author || cur.author).trim(),
            category: (payload.category !== undefined ? payload.category : cur.category) || "",
            intro: (payload.intro !== undefined ? payload.intro : cur.intro) || "",
            coverUrl: (payload.coverUrl || cur.coverUrl) || "covers/1342.jpg"
          };
          if (ov.added[id]) {
            ov.added[id] = Object.assign({}, cur, patch);
          } else {
            ov.edited[id] = Object.assign({}, ov.edited[id] || {}, patch);
          }
          writeOverlay(ov);
          return ok(Object.assign({}, cur, patch));
        });
      }

      // 删除
      if (m1 && method === "DELETE") {
        return mergedBooks().then(function (list) {
          var id = parseInt(m1[1], 10);
          var ov = readOverlay();
          var book = list.filter(function (b) { return b.id === id; })[0];
          if (!book) return fail("书籍不存在", 404);
          var chapters = book.chapterCount || 0;
          if (ov.added[id]) delete ov.added[id];
          if (ov.deleted.indexOf(id) < 0) ov.deleted.push(id);
          delete ov.edited[id];
          writeOverlay(ov);
          return ok({ deletedBooks: 1, deletedChapters: chapters, remainingChapters: 0 });
        });
      }

      // 列表
      if (method === "GET" || !method) {
        return mergedBooks().then(function (list) {
          var kw = (query.keyword || "").trim().toLowerCase();
          var out = kw ? list.filter(function (b) {
            return (b.title || "").toLowerCase().indexOf(kw) >= 0 ||
                   (b.author || "").toLowerCase().indexOf(kw) >= 0 ||
                   (b.category || "").toLowerCase().indexOf(kw) >= 0;
          }) : list;
          var page = parseInt(query.page || "1", 10) || 1;
          var size = parseInt(query.size || "10", 10) || 10;
          return ok({
            list: out.slice((page - 1) * size, (page - 1) * size + size),
            total: out.length, page: page, size: size
          });
        });
      }
      return Promise.resolve(fail("不支持的请求", 405));
    }

    // ---------- 章节 ----------
    var m2 = path.match(/^\/books\/(\d+)\/chapters\/(\d+)\/?$/);
    if (m2) {
      return fetch(BASE_PATH + "api/books/" + m2[1] + ".json")
        .then(function (r) { return r.json(); })
        .then(function (d) {
          var no = parseInt(m2[2], 10);
          var ch = (d.chapters || []).filter(function (c) { return c.chapterNo === no; })[0];
          if (!ch) return fail("章节不存在", 404);
          return ok({ chapterNo: ch.chapterNo, title: ch.title, content: ch.content });
        })
        .catch(function () { return fail("章节不存在（这是静态演示版新增的书，没有正文）", 404); });
    }

    // ---------- 书籍详情 ----------
    var m3 = path.match(/^\/books\/(\d+)\/?$/);
    if (m3) {
      var bid = parseInt(m3[1], 10);
      var ovNow = readOverlay();
      if (ovNow.added[bid]) {
        var nb2 = ovNow.added[bid];
        return Promise.resolve(ok(Object.assign({}, nb2, { chapters: [] })));
      }
      return fetch(BASE_PATH + "api/books/" + bid + ".json")
        .then(function (r) { return r.json(); })
        .then(function (d) {
          var book = Object.assign({}, d.book);
          if (ovNow.edited[bid]) Object.assign(book, ovNow.edited[bid]);
          book.chapters = (d.chapters || []).map(function (c) {
            return { chapterNo: c.chapterNo, title: c.title };
          });
          return ok(book);
        });
    }

    // ---------- 书架列表 ----------
    if (/^\/books\/?$/.test(path)) {
      return mergedBooks().then(function (list) {
        var kw = (query.keyword || "").trim().toLowerCase();
        var out = kw ? list.filter(function (b) {
          return (b.title || "").toLowerCase().indexOf(kw) >= 0 ||
                 (b.author || "").toLowerCase().indexOf(kw) >= 0 ||
                 (b.category || "").toLowerCase().indexOf(kw) >= 0;
        }) : list;
        var page = parseInt(query.page || "1", 10) || 1;
        var size = parseInt(query.size || "12", 10) || 12;
        return ok({
          list: out.slice((page - 1) * size, (page - 1) * size + size),
          total: out.length, page: page, size: size
        });
      });
    }

    return Promise.resolve(fail("not found", 404));
  }

  function FakeXHR() {
    this.readyState = 0;
    this.status = 0;
    this.statusText = "";
    this.responseText = "";
    this.response = "";
    this.timeout = 0;
    this.withCredentials = false;
    this.upload = { addEventListener: function () {} };
    this._headers = {};
    this._listeners = {};
    this._respHeaders = "content-type: application/json\r\n";
    this._body = null;
  }
  FakeXHR.prototype.open = function (method, url) {
    this._method = (method || "GET").toUpperCase();
    this._url = url;
    this.readyState = 1;
    this._emit("readystatechange");
  };
  FakeXHR.prototype.setRequestHeader = function (k, v) { this._headers[k] = v; };
  FakeXHR.prototype.getAllResponseHeaders = function () { return this._respHeaders; };
  FakeXHR.prototype.getResponseHeader = function (k) {
    return k.toLowerCase() === "content-type" ? "application/json" : null;
  };
  FakeXHR.prototype.addEventListener = function (t, fn) {
    (this._listeners[t] = this._listeners[t] || []).push(fn);
  };
  FakeXHR.prototype.removeEventListener = function () {};
  FakeXHR.prototype._emit = function (t) {
    var ev = { type: t, target: this, currentTarget: this, lengthComputable: false };
    var f = this["on" + t];
    if (typeof f === "function") { try { f.call(this, ev); } catch (e) { console.error(e); } }
    (this._listeners[t] || []).forEach(function (fn) {
      try { fn.call(this, ev); } catch (e) { console.error(e); }
    }, this);
  };
  FakeXHR.prototype.abort = function () { this._aborted = true; this._emit("abort"); };
  FakeXHR.prototype.send = function (body) {
    var self = this;
    handle(this._url, this._method, body).then(function (text) {
      if (self._aborted) return;
      self.status = 200;
      self.statusText = "OK";
      self.responseText = text;
      self.response = text;
      self.readyState = 4;
      self._emit("readystatechange");
      self._emit("load");
      self._emit("loadend");
    }).catch(function (e) {
      self.status = 500;
      self.statusText = "ERROR";
      self.responseText = JSON.stringify({ code: 500, message: String(e), data: null });
      self.response = self.responseText;
      self.readyState = 4;
      self._emit("readystatechange");
      self._emit("error");
      self._emit("loadend");
    });
  };

  window.XMLHttpRequest = FakeXHR;
})();
