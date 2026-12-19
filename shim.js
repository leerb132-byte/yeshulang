/* 예슐랭 가이드 — 저장소 연결부.
   화면 코드(app)는 예전 서버 주소(api/...)로 요청한다. 이 파일이 그 요청을 받아
   Supabase(기록·사진·로그인)와 카카오 지도(가게 검색)로 처리한다. 설정은 config.js. */
(function () {
  'use strict';
  var CFG = window.YESHULANG_CONFIG || {};
  var CATEGORIES = ['일식', '양식', '카페·디저트', '한식', '중식', '바·술집', '기타'];
  var REVISITS = ['again', 'hold', 'once'];
  var AREA_RULES = [['기장','기장'],['해운대','해운대'],['수영','광안리·수영'],['부산진','서면'],['남구','남구'],['동래','동래'],['연제','연제'],['금정','금정'],['사하','사하'],['사상','사상'],['영도','영도'],['중구','중구'],['서구','서구'],['동구','동구'],['북구','북구'],['강서','강서'],['거제','거제'],['양산','양산'],['김해','김해'],['울산','울산'],['경남','경남']];
  var COLS = ['id','type','name','category','rating','revisit','note','address','area','latitude','longitude','maps_url','photo_url','photo_path','photo_version','author','created_at','updated_at'];
  var realFetch = window.fetch.bind(window);

  function configured() {
    return CFG.SUPABASE_URL && CFG.SUPABASE_KEY && !/여기에/.test(CFG.SUPABASE_URL + CFG.SUPABASE_KEY);
  }
  var sb = (configured() && window.supabase) ? window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_KEY) : null;
  window.__yeshulangSb = sb;

  // ───── 로그인 ─────
  var sessionP = sb ? sb.auth.getSession().then(function (r) { return r.data.session; }).catch(function () { return null; }) : Promise.resolve(null);
  function getMe() { return sessionP.then(function (s) { return s ? s.user.id : null; }); }
  window.__yeshulangMe = getMe;
  if (sb) sb.auth.onAuthStateChange(function (ev, s) {
    if (ev === 'SIGNED_IN' && !window.__ysSignedIn) { window.__ysSignedIn = true; sessionP = Promise.resolve(s); }
    if (ev === 'SIGNED_OUT') location.reload();
  });

  function showGate(kind) {
    document.addEventListener('DOMContentLoaded', function () { gate(kind); });
    if (document.readyState !== 'loading') gate(kind);
  }
  function gate(kind) {
    var g = document.getElementById('gate'); if (!g || !g.hidden) return;
    g.hidden = false;
    var msg = document.getElementById('gateMsg');
    var form = document.getElementById('gateForm');
    if (kind === 'config') {
      form.hidden = true;
      msg.textContent = '아직 설정 전이에요. config.js에 Supabase 주소와 키를 넣어 주세요.';
      return;
    }
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var email = document.getElementById('gateEmail').value.trim();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { msg.textContent = '메일 주소를 다시 확인해 주세요.'; return; }
      var btn = document.getElementById('gateBtn'); btn.disabled = true;
      msg.textContent = '보내는 중…';
      sb.auth.signInWithOtp({ email: email, options: { emailRedirectTo: location.origin + location.pathname } }).then(function (r) {
        btn.disabled = false;
        if (r.error) {
          msg.textContent = /not allowed|signups/i.test(r.error.message) ? '등록된 메일이 아니에요.' :
            /rate|seconds/i.test(r.error.message) ? '잠시 뒤에 다시 눌러 주세요. (메일은 1분에 한 번)' : '보내지 못했어요: ' + r.error.message;
          return;
        }
        msg.textContent = email + ' 메일함에서 "로그인" 링크를 눌러 주세요. 이 화면은 닫아도 돼요.';
      });
    });
  }

  // ───── 유틸 ─────
  function nowKst() { var d = new Date(Date.now() + 9 * 3600 * 1000); return d.toISOString().slice(0, 19) + '+09:00'; }
  function clean(v, max) { return String(v == null ? '' : v).trim().slice(0, max); }
  function areaOf(a) { if (!a) return ''; for (var i = 0; i < AREA_RULES.length; i++) if (a.indexOf(AREA_RULES[i][0]) >= 0) return AREA_RULES[i][1]; return '기타'; }
  function coord(v, lo, hi) { if (v === null || v === undefined || v === '') return null; var n = Number(v); if (!isFinite(n) || n < lo || n > hi) return null; return Math.round(n * 1e7) / 1e7; }
  function uid() { var s = ''; var a = new Uint8Array(6); crypto.getRandomValues(a); a.forEach(function (b) { s += ('0' + b.toString(16)).slice(-2); }); return s; }

  function validate(data, type) {
    var name = clean(data.name, 60);
    if (!name) return { error: '이름을 적어 주세요.' };
    var category = '';
    if (type !== 'homecook') { category = clean(data.category, 20); if (category && CATEGORIES.indexOf(category) < 0) category = '기타'; }
    var note = clean(data.note, 300);
    var rating = null, revisit = '';
    if (type !== 'wishlist') {
      if (data.rating === null || data.rating === undefined || data.rating === '') return { error: '별점을 골라 주세요.' };
      rating = Number(data.rating);
      if (!isFinite(rating)) return { error: '별점은 숫자여야 해요.' };
      if (rating < 0.5 || rating > 7.0 || Math.abs(rating * 2 - Math.round(rating * 2)) > 1e-9) return { error: '별점은 0.5~7.0 사이, 0.5점 단위로 골라 주세요.' };
      revisit = clean(data.revisit, 10) || 'again';
      if (REVISITS.indexOf(revisit) < 0) return { error: '재방문 의사를 골라 주세요.' };
    }
    var address = '', area = '', lat = null, lng = null, maps = '';
    if (type === 'visited' || type === 'wishlist') {
      address = clean(data.address, 160);
      lat = coord(data.latitude, -90, 90); lng = coord(data.longitude, -180, 180);
      if ((lat === null) !== (lng === null)) return { error: '위도와 경도는 둘 다 넣거나 둘 다 비워 주세요.' };
      maps = clean(data.maps_url, 500);
      if (maps && !/^https?:\/\//.test(maps)) maps = '';
      if (!maps && lat !== null) maps = 'https://map.kakao.com/link/map/' + encodeURIComponent(name) + ',' + lat + ',' + lng;
      area = areaOf(address);
    }
    return { f: { name: name, category: category, rating: rating, revisit: revisit, note: note, address: address, area: area, latitude: lat, longitude: lng, maps_url: maps } };
  }

  function row(it) { var o = {}; COLS.forEach(function (k) { o[k] = it[k] === undefined ? null : it[k]; }); return o; }
  function pub(it) {
    var o = row(it);
    o.photo_version = it.photo_version || 0;
    o.photo_url = it.photo_url || '';
    o.has_photo = !!o.photo_url;
    o.author = it.author || '';
    return o;
  }

  var store = {
    list: function () {
      return sb.from('items').select('*').then(function (r) { if (r.error) throw r.error; return r.data || []; });
    },
    get: function (id) {
      return sb.from('items').select('*').eq('id', id).maybeSingle().then(function (r) { if (r.error) throw r.error; return r.data; });
    },
    put: function (it) {
      return sb.from('items').upsert(row(it)).then(function (r) { if (r.error) throw r.error; });
    },
    remove: function (id) {
      return sb.from('items').delete().eq('id', id).then(function (r) { if (r.error) throw r.error; });
    },
  };

  function dataUrlToBlob(u) {
    var m = /^data:(image\/(?:jpeg|jpg|png|webp));base64,(.+)$/.exec(u || '');
    if (!m) return null;
    var bin = atob(m[2]); var arr = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    if (arr.length > 400 * 1024) return 'big';
    return new Blob([arr], { type: m[1] === 'image/jpg' ? 'image/jpeg' : m[1] });
  }

  // ───── 카카오 지도 SDK ─────
  var kakaoP = null;
  window.__kakaoReady = function () {
    if (kakaoP) return kakaoP;
    kakaoP = new Promise(function (res, rej) {
      var key = CFG.KAKAO_JS_KEY;
      if (!key || /여기에/.test(key)) { rej(new Error('nokey')); return; }
      var s = document.createElement('script');
      s.src = 'https://dapi.kakao.com/v2/maps/sdk.js?autoload=false&libraries=services&appkey=' + encodeURIComponent(key);
      s.onload = function () { try { kakao.maps.load(function () { res(kakao); }); } catch (e) { rej(e); } };
      s.onerror = function () { rej(new Error('sdk')); };
      document.head.appendChild(s);
      setTimeout(function () { rej(new Error('timeout')); }, 12000);
    });
    kakaoP.catch(function () { kakaoP = null; });
    return kakaoP;
  };

  // 카카오 분류 → 앱 음식 종류
  window.__catFromKakao = function (name, group) {
    var n = name || '';
    if (group === 'CE7' || /카페|디저트|제과|베이커리|간식|아이스크림|도넛|케이크/.test(n)) return '카페·디저트';
    if (/일식|초밥|돈까스|라멘|우동|이자카야|일본/.test(n)) return '일식';
    if (/중식|중국|중화/.test(n)) return '중식';
    if (/양식|이탈리|파스타|피자|스테이크|프랑스|햄버거|브런치|멕시|스페인/.test(n)) return '양식';
    if (/술집|호프|바\b|와인|칵테일|포차|맥주/.test(n)) return '바·술집';
    if (/한식|국밥|고기|구이|찌개|냉면|해물|횟집|회|분식|족발|보쌈|치킨|닭/.test(n)) return '한식';
    return '기타';
  };
  window.__placeFromKakao = function (p) {
    return {
      name: p.place_name,
      address: p.road_address_name || p.address_name || '',
      latitude: Number(p.y), longitude: Number(p.x),
      maps_url: p.place_url || '',
      category: window.__catFromKakao(p.category_name, p.category_group_code),
      category_name: (p.category_name || '').split('>').pop().trim(),
      distance: p.distance ? Number(p.distance) : null,
    };
  };

  function json(status, body) { return new Response(JSON.stringify(body), { status: status, headers: { 'Content-Type': 'application/json' } }); }
  function err(status, msg) { return json(status, { ok: false, error: msg }); }
  function never() { return new Promise(function () {}); }

  function route(method, path, body) {
    var m;
    if (method === 'GET' && path === 'api/load') {
      if (!sb) { showGate('config'); return never(); }
      return sessionP.then(function (s) {
        if (!s) { showGate('login'); return never(); }
        return store.list().then(function (items) {
          items.sort(function (a, b) { return a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : a.id < b.id ? -1 : 1; });
          window.dispatchEvent(new CustomEvent('ys:items', { detail: items }));
          return json(200, { ok: true, items: items.map(pub) });
        });
      });
    }
    if (method === 'POST' && path === 'api/search-place') {
      var q = clean(body && body.query, 80);
      if (!q) return Promise.resolve(err(400, '찾을 가게 이름을 적어 주세요.'));
      return window.__kakaoReady().then(function (k) {
        return new Promise(function (res) {
          var ps = new k.maps.services.Places();
          var opt = { size: 7 };
          if (window.__ysMapCenter) { opt.location = window.__ysMapCenter(); opt.radius = 20000; }
          ps.keywordSearch(q, function (data, status) {
            if (status === k.maps.services.Status.OK) res(json(200, { ok: true, places: data.map(window.__placeFromKakao) }));
            else if (status === k.maps.services.Status.ZERO_RESULT) res(json(200, { ok: true, places: [] }));
            else res(err(502, '가게 검색이 지금은 안 돼요. 잠시 뒤 다시 해 주세요.'));
          }, opt);
        });
      }).catch(function () { return err(502, '카카오 지도를 불러오지 못했어요. config.js의 카카오 키를 확인해 주세요.'); });
    }
    if (method === 'POST' && path === 'api/items') {
      var type = body && body.type;
      if (['visited', 'wishlist', 'homecook'].indexOf(type) < 0) return Promise.resolve(err(400, '기록 종류를 골라 주세요.'));
      var v = validate(body, type); if (v.error) return Promise.resolve(err(400, v.error));
      var t = nowKst();
      var it = Object.assign({ id: uid(), type: type, photo_version: 0, photo_url: '', photo_path: '', created_at: t, updated_at: t }, v.f);
      return getMe().then(function (me) { it.author = me; return store.put(it); }).then(function () { return json(200, { ok: true, item: pub(it) }); });
    }
    if ((m = /^api\/items\/([^\/]+)\/visit$/.exec(path)) && method === 'POST') {
      return store.get(m[1]).then(function (old) {
        if (!old) return err(404, '기록을 찾지 못했어요.');
        if (old.type !== 'wishlist') return err(400, '찜 목록 기록만 다녀온 곳으로 옮길 수 있어요.');
        var v = validate(Object.assign({}, old, body || {}), 'visited'); if (v.error) return err(400, v.error);
        var it = Object.assign({}, old, v.f, { type: 'visited', updated_at: nowKst() });
        return store.put(it).then(function () { return json(200, { ok: true, item: pub(it) }); });
      });
    }
    if ((m = /^api\/items\/([^\/]+)\/photo$/.exec(path)) && method === 'POST') {
      return store.get(m[1]).then(function (old) {
        if (!old) return err(404, '기록을 찾지 못했어요.');
        var blob = dataUrlToBlob(body && body.data);
        if (!blob) return err(400, '사진 형식을 확인해 주세요.');
        if (blob === 'big') return err(413, '사진이 너무 커요.');
        var ver = (old.photo_version || 0) + 1;
        var path2 = old.id + '-' + ver + '.' + (blob.type === 'image/png' ? 'png' : blob.type === 'image/webp' ? 'webp' : 'jpg');
        return sb.storage.from('photos').upload(path2, blob, { contentType: blob.type, upsert: true }).then(function (r) {
          if (r.error) throw r.error;
          var url = sb.storage.from('photos').getPublicUrl(path2).data.publicUrl;
          if (old.photo_path) sb.storage.from('photos').remove([old.photo_path]);
          var it = Object.assign({}, old, { photo_url: url, photo_path: path2, photo_version: ver, updated_at: nowKst() });
          return store.put(it).then(function () { return json(200, { ok: true, item: pub(it) }); });
        });
      }).catch(function () { return err(502, '사진을 저장하지 못했어요.'); });
    }
    if ((m = /^api\/photo\/([^\/]+)$/.exec(path)) && method === 'DELETE') {
      return store.get(m[1]).then(function (old) {
        if (!old) return err(404, '기록을 찾지 못했어요.');
        if (old.photo_path) sb.storage.from('photos').remove([old.photo_path]);
        var it = Object.assign({}, old, { photo_url: '', photo_path: '', photo_version: (old.photo_version || 0) + 1, updated_at: nowKst() });
        return store.put(it).then(function () { return json(200, { ok: true, item: pub(it) }); });
      });
    }
    if ((m = /^api\/items\/([^\/]+)$/.exec(path))) {
      if (method === 'PUT') {
        return store.get(m[1]).then(function (old) {
          if (!old) return err(404, '기록을 찾지 못했어요.');
          var v = validate(body || {}, old.type); if (v.error) return err(400, v.error);
          var it = Object.assign({}, old, v.f, { updated_at: nowKst() });
          return store.put(it).then(function () { return json(200, { ok: true, item: pub(it) }); });
        });
      }
      if (method === 'DELETE') {
        return store.get(m[1]).then(function (old) {
          if (!old) return err(404, '기록을 찾지 못했어요.');
          if (old.photo_path) sb.storage.from('photos').remove([old.photo_path]);
          return store.remove(m[1]).then(function () { return json(200, { ok: true, deleted: m[1] }); });
        });
      }
    }
    return Promise.resolve(err(404, '없는 주소예요.'));
  }

  window.fetch = function (input, opts) {
    var path = typeof input === 'string' ? input : (input && input.url) || '';
    if (/^api\//.test(path)) {
      var method = ((opts && opts.method) || 'GET').toUpperCase();
      var body = null;
      if (opts && opts.body) { try { body = JSON.parse(opts.body); } catch (e) {} }
      return route(method, path.split('?')[0], body).catch(function (e) {
        var msg = e && e.message ? String(e.message) : '';
        if (/JWT|auth|permission|row-level/i.test(msg)) return err(401, '로그인이 풀렸어요. 새로고침해 주세요.');
        return err(500, '요청을 처리하지 못했어요.');
      });
    }
    return realFetch(input, opts);
  };

  // ───── 작성자 없는 기록 가져오기 + 로그아웃 ─────
  window.addEventListener('ys:items', function (e) {
    var orphans = (e.detail || []).filter(function (x) { return !x.author; });
    var bar = document.getElementById('claimBar');
    if (!bar) return;
    bar.hidden = orphans.length === 0;
    document.getElementById('claimText').textContent = '작성자 없는 기록 ' + orphans.length + '곳이 있어요 (예전 수첩에서 옮긴 기록).';
  });
  document.addEventListener('DOMContentLoaded', function () {
    var cb = document.getElementById('claimBtn');
    if (cb) cb.addEventListener('click', function () {
      cb.disabled = true;
      getMe().then(function (me) {
        return sb.from('items').update({ author: me }).is('author', null);
      }).then(function () { location.reload(); });
    });
    var lo = document.getElementById('logoutBtn');
    if (lo) lo.addEventListener('click', function () { if (sb) sb.auth.signOut(); });
    sessionP.then(function (s) { if (lo) lo.hidden = !s; });
  });
})();
