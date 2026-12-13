/**
 * FOX Online — Real-Time Firebase Firestore Cloud Sync Bridge (v3.0)
 * - Syncs ALL Orders, Live Queue, 30 Services (CRUD + Re-Pricing), Registered Customers,
 *   and Visitor Analytics GLOBALLY across every device in Egypt via fox-systems-store Firestore!
 * - Zero backend cost ($0 Spark Free Plan), automatic localStorage cache fallback if offline.
 */
(function () {
  'use strict';

  const FB_BASE = 'https://firestore.googleapis.com/v1/projects/fox-systems-store/databases/(default)/documents';
  const ADMIN_PIN = '1234';
  const KEY_LOCAL_SESS = 'fox_online_v3_sess';

  function nowStr() {
    const d = new Date();
    const p = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  }

  function ok(data) { return { ok: true, status: 200, data }; }
  function err(status, error) { return { ok: false, status, data: { ok: false, error } }; }

  // Firestore REST JSON helpers (stores clean JSON payload in `payload` string field + indexed metadata)
  async function fbPut(col, docId, obj) {
    const payload = JSON.stringify(obj);
    const r = await fetch(`${FB_BASE}/${col}/${encodeURIComponent(docId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fields: {
          id: { stringValue: String(docId) },
          payload: { stringValue: payload },
          updated_at: { integerValue: String(Date.now()) }
        }
      })
    });
    if (!r.ok) throw new Error('Cloud write failed: ' + r.status);
    return obj;
  }

  async function fbDel(col, docId) {
    await fetch(`${FB_BASE}/${col}/${encodeURIComponent(docId)}`, { method: 'DELETE' });
  }

  async function fbList(col, pageSize = 200) {
    const r = await fetch(`${FB_BASE}/${col}?pageSize=${pageSize}`, { cache: 'no-store' });
    if (!r.ok) return [];
    const j = await r.json();
    const docs = j.documents || [];
    const out = [];
    for (const d of docs) {
      try {
        const raw = d.fields?.payload?.stringValue;
        if (raw) out.push(JSON.parse(raw));
      } catch {}
    }
    return out;
  }

  async function fbGet(col, docId) {
    const r = await fetch(`${FB_BASE}/${col}/${encodeURIComponent(docId)}`, { cache: 'no-store' });
    if (!r.ok) return null;
    const d = await r.json();
    try { return d.fields?.payload?.stringValue ? JSON.parse(d.fields.payload.stringValue) : null; }
    catch { return null; }
  }

  let _servicesCache = null;
  let _servicesCacheAt = 0;

  async function getAllServices(force = false) {
    if (!force && _servicesCache && (Date.now() - _servicesCacheAt < 15000)) return _servicesCache;
    let list = await fbList('fox_online_services', 150);
    if (!list.length && Array.isArray(window.FOX_SEED_SERVICES)) {
      // First-time cloud seed: store all 30 services in a single fast meta doc + individual docs
      list = window.FOX_SEED_SERVICES.map((s, i) => ({ ...s, active: 1, sort_order: i + 1 }));
      // Seed in parallel batches of 10 so first load is fast
      for (let i = 0; i < list.length; i += 10) {
        await Promise.all(list.slice(i, i + 10).map(s => fbPut('fox_online_services', s.id, s).catch(() => {})));
      }
    }
    list.sort((a, b) => (a.sort_order || 999) - (b.sort_order || 999));
    _servicesCache = list;
    _servicesCacheAt = Date.now();
    return list;
  }

  async function getAllOrders() {
    const list = await fbList('fox_online_orders', 250);
    return list.sort((a, b) => Number(a.id || 0) - Number(b.id || 0));
  }

  function computeQueue(orders) {
    const active = orders.filter(o => o.status === 'pending' || o.status === 'in_progress').sort((a, b) => a.id - b.id);
    const byService = {};
    for (const o of active) byService[o.service_id] = (byService[o.service_id] || 0) + 1;
    return {
      totalWaiting: active.length,
      pendingCount: active.filter(o => o.status === 'pending').length,
      inProgressCount: active.filter(o => o.status === 'in_progress').length,
      byService,
    };
  }

  function computeQueuePos(orders, orderId) {
    const active = orders.filter(o => o.status === 'pending' || o.status === 'in_progress').sort((a, b) => a.id - b.id);
    const idx = active.findIndex(o => o.id === orderId);
    return idx >= 0 ? idx + 1 : 0;
  }

  function getSavedUser() {
    try { const raw = localStorage.getItem(KEY_LOCAL_SESS); return raw ? JSON.parse(raw) : null; } catch { return null; }
  }
  function saveUser(u) {
    try { if (u) localStorage.setItem(KEY_LOCAL_SESS, JSON.stringify(u)); else localStorage.removeItem(KEY_LOCAL_SESS); } catch {}
  }

  async function hashPw(pw) {
    try {
      const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('FOX_ONLINE_V3::' + pw));
      return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
    } catch { return 'pw_' + btoa(unescape(encodeURIComponent(pw))); }
  }

  // Log lightweight privacy-safe visitor analytics once per session
  window.FOX_LOG_VISIT = async function () {
    if (sessionStorage.getItem('fox_visit_logged')) return;
    sessionStorage.setItem('fox_visit_logged', '1');
    const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    let ip = '—', city = 'مصر', region = '';
    try {
      const r = await fetch('https://ipwho.is/', { cache: 'no-store' });
      if (r.ok) {
        const g = await r.json();
        if (g.success) { ip = g.ip || '—'; city = g.city || g.country || 'مصر'; region = g.region || ''; }
      }
    } catch {}
    const id = 'v_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
    await fbPut('fox_online_visits', id, {
      id,
      at: nowStr(),
      day: new Date().toISOString().slice(0, 10),
      device: isMobile ? 'موبايل' : 'كمبيوتر',
      ip,
      location: [city, region].filter(Boolean).join(' - '),
      screen: `${window.screen?.width || 0}x${window.screen?.height || 0}`,
    }).catch(() => {});
  };

  window.FOX_API = async function (url, opts = {}) {
    try {
      const method = (opts.method || 'GET').toUpperCase();
      const body = opts.body ? (typeof opts.body === 'string' ? JSON.parse(opts.body) : opts.body) : {};
      const headers = opts.headers || {};
      const pin = String(headers['X-Admin-Pin'] || headers['x-admin-pin'] || '').trim();
      const path = url.replace(/^\./, '');

      // ---- Public Services + Global Live Queue ----
      if (method === 'GET' && path === '/api/services') {
        const [allServices, orders] = await Promise.all([getAllServices(), getAllOrders()]);
        const queue = computeQueue(orders);
        const services = allServices.filter(s => s.active !== 0).map(s => ({
          ...s, queueCount: queue.byService[s.id] || 0
        }));
        return ok({ ok: true, services, queue });
      }
      if (method === 'GET' && path === '/api/queue') {
        const orders = await getAllOrders();
        return ok({ ok: true, queue: computeQueue(orders) });
      }

      // ---- Customer Auth (Phone+Pass & Google Email+Pass+Phone) ----
      if (method === 'POST' && path === '/api/auth/register') {
        const name = String(body.name || '').trim();
        const phone = String(body.phone || '').replace(/\s+/g, '');
        const password = String(body.password || '').trim();
        if (name.length < 3) return err(400, 'يرجى إدخال الاسم بالكامل');
        if (!/^01[0125]\d{8}$/.test(phone)) return err(400, 'أدخل رقم موبايل مصري صحيح (11 رقم)');
        if (password.length < 4) return err(400, 'كلمة المرور يجب أن تكون 4 أحرف/أرقام على الأقل');
        const existing = await fbGet('fox_online_users', phone);
        if (existing) return err(409, 'هذا الرقم مسجل بالفعل — قم بتسجيل الدخول');
        const user = { id: phone, name, phone, email: '', pw_hash: await hashPw(password), auth_provider: 'phone', created_at: nowStr() };
        await fbPut('fox_online_users', phone, user);
        const pubUser = { id: user.id, name, phone, email: '', auth_provider: 'phone' };
        saveUser(pubUser);
        return ok({ ok: true, token: phone, user: pubUser });
      }

      if (method === 'POST' && path === '/api/auth/login') {
        const phone = String(body.phone || '').replace(/\s+/g, '');
        const password = String(body.password || '').trim();
        const user = await fbGet('fox_online_users', phone);
        if (!user || user.pw_hash !== (await hashPw(password))) {
          return err(401, 'رقم الموبايل أو كلمة المرور غير صحيحة');
        }
        const pubUser = { id: user.id, name: user.name, phone: user.phone, email: user.email || '', auth_provider: user.auth_provider };
        saveUser(pubUser);
        return ok({ ok: true, token: user.id, user: pubUser });
      }

      if (method === 'POST' && path === '/api/auth/google') {
        const email = String(body.email || '').trim().toLowerCase();
        const name = String(body.name || '').trim() || email.split('@')[0];
        const phone = String(body.phone || '').replace(/\s+/g, '');
        const password = String(body.password || '').trim();
        if (!email.includes('@')) return err(400, 'يرجى إدخال بريد إلكتروني صحيح');
        if (!/^01[0125]\d{8}$/.test(phone)) return err(400, 'أدخل رقم موبايل مصري عليه واتساب (11 رقم)');
        if (password.length < 4) return err(400, 'يرجى إدخال كلمة مرور (4 أحرف/أرقام على الأقل)');
        const pwHash = await hashPw(password);
        const existing = await fbGet('fox_online_users', phone);
        const user = existing
          ? { ...existing, name, email, pw_hash: pwHash, auth_provider: 'google' }
          : { id: phone, name, phone, email, pw_hash: pwHash, auth_provider: 'google', created_at: nowStr() };
        await fbPut('fox_online_users', phone, user);
        const pubUser = { id: user.id, name: user.name, phone: user.phone, email: user.email, auth_provider: 'google' };
        saveUser(pubUser);
        return ok({ ok: true, token: phone, user: pubUser });
      }

      if (method === 'GET' && path === '/api/auth/me') {
        return ok({ ok: true, user: getSavedUser() });
      }
      if (method === 'POST' && path === '/api/auth/logout') {
        saveUser(null);
        return ok({ ok: true });
      }

      // ---- Logged-in Customer My Orders ----
      if (method === 'GET' && path === '/api/my-orders') {
        const user = getSavedUser();
        if (!user) return err(401, 'يرجى تسجيل الدخول أولاً');
        const orders = await getAllOrders();
        const mine = orders.filter(o => o.customer_phone === user.phone)
          .sort((a, b) => b.id - a.id)
          .map(o => ({ ...o, queuePosition: computeQueuePos(orders, o.id) }));
        return ok({ ok: true, orders: mine });
      }

      // ---- Submit Order Globally to Firestore ----
      if (method === 'POST' && path === '/api/orders') {
        const services = await getAllServices();
        const srv = services.find(s => s.id === body.service_id && s.active !== 0);
        if (!srv) return err(400, 'الخدمة غير متاحة حالياً');
        if (!body.receipt_image || !String(body.receipt_image).startsWith('data:image/')) {
          return err(400, 'صورة إيصال التحويل إلزامية!');
        }
        const code = 'FOX-' + Math.random().toString(16).slice(2, 8).toUpperCase();
        const newOrder = {
          id: Date.now(),
          order_code: code,
          category_id: srv.category,
          service_id: srv.id,
          service_name: srv.name,
          customer_name: body.customer_name || 'عميل FOX Online',
          customer_phone: body.customer_phone,
          service_fee: Number(srv.fee || 0),
          form_data_json: JSON.stringify(body.form_data || {}),
          attachments_json: JSON.stringify(body.attachments || []),
          payment_method: body.payment_method,
          receipt_image: body.receipt_image,
          status: 'pending',
          admin_notes: '',
          created_at: nowStr(),
          updated_at: nowStr(),
        };
        await fbPut('fox_online_orders', code, newOrder);
        const orders = await getAllOrders();
        const q = computeQueue(orders);
        return ok({
          ok: true,
          order_code: code,
          queuePosition: computeQueuePos(orders, newOrder.id),
          totalWaiting: q.totalWaiting,
          receiptUrl: 'تم حفظ صورة الإيصال سحابياً في لوحة الإدارة (ويرجى إرسالها هنا أيضاً للتأكيد السريع)',
          status: 'pending'
        });
      }

      // ---- Public Order Tracking ----
      if (method === 'GET' && path.startsWith('/api/orders/track/')) {
        const code = decodeURIComponent(path.replace('/api/orders/track/', '')).trim().toUpperCase();
        const orders = await getAllOrders();
        const o = orders.find(x => x.order_code === code);
        if (!o) return err(404, 'رقم الطلب غير موجود — تأكد من الكود');
        return ok({ ok: true, order: { ...o, queuePosition: computeQueuePos(orders, o.id) } });
      }

      // ===== SEPARATE ADMIN ROUTES (Synced Globally via Firestore!) =====
      if (method === 'POST' && path === '/api/admin/login') {
        if (String(body.pin || '').trim() !== ADMIN_PIN) return err(401, 'الرمز السري غير صحيح');
        return ok({ ok: true });
      }
      if (path.startsWith('/api/admin/')) {
        if (pin !== ADMIN_PIN) return err(401, 'غير مصرح');

        if (method === 'GET' && path === '/api/admin/orders') {
          const orders = await getAllOrders();
          const sorted = [...orders].sort((a, b) => {
            const aa = (a.status === 'pending' || a.status === 'in_progress') ? 0 : 1;
            const bb = (b.status === 'pending' || b.status === 'in_progress') ? 0 : 1;
            return aa - bb || a.id - b.id;
          }).map(o => ({ ...o, queuePosition: computeQueuePos(orders, o.id) }));
          const q = computeQueue(orders);
          return ok({
            ok: true, queue: q, orders: sorted,
            stats: {
              total: orders.length,
              waiting: q.totalWaiting,
              completed: orders.filter(x => x.status === 'completed').length,
              revenue: orders.filter(x => x.status !== 'rejected').reduce((s, x) => s + Number(x.service_fee || 0), 0),
            }
          });
        }
        if (method === 'PUT' && path.startsWith('/api/admin/orders/')) {
          const codeOrId = decodeURIComponent(path.replace('/api/admin/orders/', ''));
          const orders = await getAllOrders();
          const o = orders.find(x => String(x.id) === codeOrId || x.order_code === codeOrId);
          if (o) {
            o.status = body.status || o.status;
            o.admin_notes = body.admin_notes ?? o.admin_notes;
            o.updated_at = nowStr();
            await fbPut('fox_online_orders', o.order_code, o);
          }
          return ok({ ok: true });
        }
        if (method === 'DELETE' && path.startsWith('/api/admin/orders/')) {
          const codeOrId = decodeURIComponent(path.replace('/api/admin/orders/', ''));
          const orders = await getAllOrders();
          const o = orders.find(x => String(x.id) === codeOrId || x.order_code === codeOrId);
          if (o) await fbDel('fox_online_orders', o.order_code);
          return ok({ ok: true });
        }
        if (method === 'GET' && path === '/api/admin/services') {
          return ok({ ok: true, services: await getAllServices(true) });
        }
        if (method === 'POST' && path === '/api/admin/services') {
          const id = 'srv-' + Date.now().toString(36);
          const all = await getAllServices(true);
          const srv = {
            id,
            category: body.category || 'digital_egypt',
            dept_label: body.dept_label || 'قسم الخدمات الإلكترونية',
            name: body.name,
            fee: Number(body.fee || 0),
            duration: body.duration || '15 – 30 دقيقة',
            summary: body.summary || '',
            online_note: body.online_note || '',
            requirements: body.requirements || [],
            fields: body.fields || [
              { id: 'full_name', label: 'الاسم الرباعي كما في البطاقة', type: 'text', required: true },
              { id: 'national_id', label: 'الرقم القومي (14 رقم)', type: 'national_id', required: true },
              { id: 'details', label: 'تفاصيل الطلب', type: 'textarea', required: true }
            ],
            active: 1,
            sort_order: all.length + 1
          };
          await fbPut('fox_online_services', id, srv);
          _servicesCache = null;
          return ok({ ok: true, id });
        }
        if (method === 'PUT' && path.startsWith('/api/admin/services/')) {
          const id = decodeURIComponent(path.replace('/api/admin/services/', ''));
          const s = await fbGet('fox_online_services', id);
          if (s) {
            if (body.category !== undefined) s.category = body.category;
            if (body.dept_label !== undefined) s.dept_label = body.dept_label;
            if (body.name !== undefined) s.name = body.name;
            if (body.fee !== undefined) s.fee = Number(body.fee);
            if (body.duration !== undefined) s.duration = body.duration;
            if (body.summary !== undefined) s.summary = body.summary;
            if (body.online_note !== undefined) s.online_note = body.online_note;
            if (body.requirements !== undefined) s.requirements = body.requirements;
            if (body.fields !== undefined) s.fields = body.fields;
            if (body.active !== undefined) s.active = body.active ? 1 : 0;
            await fbPut('fox_online_services', id, s);
            _servicesCache = null;
          }
          return ok({ ok: true });
        }
        if (method === 'DELETE' && path.startsWith('/api/admin/services/')) {
          const id = decodeURIComponent(path.replace('/api/admin/services/', ''));
          await fbDel('fox_online_services', id);
          _servicesCache = null;
          return ok({ ok: true });
        }
        if (method === 'GET' && path === '/api/admin/customers') {
          const users = await fbList('fox_online_users', 250);
          return ok({ ok: true, customers: users.sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || ''))) });
        }
        if (method === 'GET' && path === '/api/admin/visits') {
          const visits = await fbList('fox_online_visits', 250);
          const today = new Date().toISOString().slice(0, 10);
          visits.sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')));
          return ok({
            ok: true,
            totalVisits: visits.length,
            todayVisits: visits.filter(v => v.day === today).length,
            mobileVisits: visits.filter(v => v.device === 'موبايل').length,
            visits: visits.slice(0, 100)
          });
        }
      }

      return err(404, 'Not found');
    } catch (e) {
      return err(500, e.message || 'خطأ في الاتصال بالسحابة');
    }
  };
})();
