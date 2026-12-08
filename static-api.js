/* 静态版数据层：把原来的 /api/v1 请求在本机用 JSON 文件应答。
   这样整套前端不用改一行，GitHub Pages 这种纯静态托管也能跑。 */
(function () {
  var BASE = (function () {
    var p = location.pathname;
    var i = p.lastIndexOf("/");
    return p.slice(0, i + 1);
  })();

  var metaCache = null;

  function getMeta() {
    if (!metaCache) {
      metaCache = fetch(BASE + "api/books.json").then(function (r) { return r.json(); });
    }
    return metaCache;
  }

  function ok(data) {
    return JSON.stringify({ code: 0, message: "success", data: data });
  }
  function fail(msg, code) {
    return JSON.stringify({ code: code || 400, message: msg || "error", data: null });
  }

  function handle(url, method) {
    var u = String(url || "");
    var qi = u.indexOf("/api/v1");
    var path = qi >= 0 ? u.slice(qi + 7) : u;      // 去掉 /api/v1
    var qs = "";
    var h = path.indexOf("?");
    if (h >= 0) { qs = path.slice(h + 1); path = path.slice(0, h); }
    var query = {};
    qs.split("&").forEach(function (kv) {
      if (!kv) return;
      var a = kv.split("=");
      query[decodeURIComponent(a[0])] = decodeURIComponent((a[1] || "").replace(/\+/g, " "));
    });

    // 详情 / 章节
    var m = path.match(/^\/books\/(\d+)\/chapters\/(\d+)\/?(?:index\.json)?$/);
    if (m) {
      return fetch(BASE + "api/books/" + m[1] + ".json")
        .then(function (r) { return r.json(); })
        .then(function (d) {
          var no = parseInt(m[2], 10);
          var ch = (d.chapters || []).filter(function (c) { return c.chapterNo === no; })[0];
          if (!ch) return fail("章节不存在", 404);
          return ok({ chapterNo: ch.chapterNo, title: ch.title, content: ch.content });
        });
    }

    m = path.match(/^\/books\/(\d+)\/?(?:index\.json)?$/);
    if (m) {
      return fetch(BASE + "api/books/" + m[1] + ".json")
        .then(function (r) { return r.json(); })
        .then(function (d) {
          var book = d.book || {};
          book.chapters = (d.chapters || []).map(function (c) {
            return { chapterNo: c.chapterNo, title: c.title };
          });
          return ok(book);
        });
    }

    // 列表
    if (/^\/books\/?(?:index\.json)?$/.test(path)) {
      return getMeta().then(function (list) {
        var kw = (query.keyword || "").trim().toLowerCase();
        var out = list;
        if (kw) {
          out = list.filter(function (b) {
            return (b.title || "").toLowerCase().indexOf(kw) >= 0 ||
                   (b.author || "").toLowerCase().indexOf(kw) >= 0 ||
                   (b.category || "").toLowerCase().indexOf(kw) >= 0;
          });
        }
        var page = parseInt(query.page || "1", 10) || 1;
        var size = parseInt(query.size || "12", 10) || 12;
        var start = (page - 1) * size;
        return ok({
          list: out.slice(start, start + size),
          total: out.length,
          page: page,
          size: size
        });
      });
    }

    // 登录态 / 后台（静态版没有服务端）
    if (/^\/auth\/me/.test(path)) {
      return Promise.resolve(ok({ id: 0, username: "guest", role: "user" }));
    }
    if (/^\/auth\//.test(path) || /^\/admin\//.test(path)) {
      return Promise.resolve(fail("静态演示版不提供后台管理，后台请在本地 Tomcat 上演示", 403));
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
    var ev = { type: t, target: this, currentTarget: this };
    var f = this["on" + t];
    if (typeof f === "function") { try { f.call(this, ev); } catch (e) { console.error(e); } }
    (this._listeners[t] || []).forEach(function (fn) {
      try { fn.call(this, ev); } catch (e) { console.error(e); }
    }, this);
  };
  FakeXHR.prototype.abort = function () { this._aborted = true; this._emit("abort"); };
  FakeXHR.prototype.send = function () {
    var self = this;
    handle(this._url, this._method).then(function (text) {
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
