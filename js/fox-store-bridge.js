/**
 * FOX Online — Hybrid API / GitHub Pages Storage Bridge
 * - Automatically detects if Node backend (/api/health) is running.
 * - On GitHub Pages (static hosting), seamlessly powers Services CRUD, Re-Pricing,
 *   Live Queue, Customer Auth (Google + Phone/Pass), Orders, and Admin Control
 *   using shared-origin storage (seka74.github.io) so /fox-online/ and /fox-online-control/
 *   sync live instantaneously with ZERO backend cost!
 */
(function () {
  'use strict';

  const KEY_SERVICES = 'fox_online_v2_services';
  const KEY_ORDERS   = 'fox_online_v2_orders';
  const KEY_USERS    = 'fox_online_v2_users';
  const KEY_SESSIONS = 'fox_online_v2_sessions';
  const ADMIN_PIN    = '1234';

  let _hasBackend = null;

  async function hasBackend() {
    if (_hasBackend !== null) return _hasBackend;
    try {
      const r = await fetch('./api/health', { cache: 'no-store' });
      const ct = r.headers.get('content-type') || '';
      _hasBackend = r.ok && ct.includes('application/json');
    } catch { _hasBackend = false; }
    return _hasBackend;
  }

  function loadJson(k, fb) {
    try { const raw = localStorage.getItem(k); return raw ? JSON.parse(raw) : fb; } catch { return fb; }
  }
  function saveJson(k, v) {
    try { localStorage.setItem(k, JSON.stringify(v)); } catch {}
  }

  function getServicesList() {
    let list = loadJson(KEY_SERVICES, null);
    if (!Array.isArray(list) || !list.length) {
      list = (window.FOX_SEED_SERVICES || []).map((s, i) => ({ ...s, active: 1, sort_order: i + 1 }));
      saveJson(KEY_SERVICES, list);
    }
    return list;
  }

  function getOrdersList() { return loadJson(KEY_ORDERS, []); }
  function getUsersList() { return loadJson(KEY_USERS, []); }
  function getSessionsMap() { return loadJson(KEY_SESSIONS, {}); }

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

  function nowStr() {
    const d = new Date();
    const p = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  }

  function ok(data) { return { ok: true, status: 200, data }; }
  function err(status, error) { return { ok: false, status, data: { ok: false, error } }; }

  async function localHandle(url, opts = {}) {
    const method = (opts.method || 'GET').toUpperCase();
    const body = opts.body ? (typeof opts.body === 'string' ? JSON.parse(opts.body) : opts.body) : {};
    const headers = opts.headers || {};
    const token = String(headers.Authorization || headers.authorization || '').replace(/^Bearer\s+/i, '').trim();
    const pin = String(headers['X-Admin-Pin'] || headers['x-admin-pin'] || '').trim();
    const path = url.replace(/^\./, '');

    // Public Services + Queue
    if (method === 'GET' && path === '/api/services') {
      const orders = getOrdersList();
      const queue = computeQueue(orders);
      const services = getServicesList().filter(s => s.active !== 0).map(s => ({
        ...s, queueCount: queue.byService[s.id] || 0
      }));
      return ok({ ok: true, services, queue });
    }
    if (method === 'GET' && path === '/api/queue') {
      return ok({ ok: true, queue: computeQueue(getOrdersList()) });
    }

    // Auth
    if (method === 'POST' && path === '/api/auth/register') {
      const name = String(body.name || '').trim();
      const phone = String(body.phone || '').replace(/\s+/g, '');
      const password = String(body.password || '').trim();
      if (name.length < 3) return err(400, 'يرجى إدخال الاسم بالكامل');
      if (!/^01[0125]\d{8}$/.test(phone)) return err(400, 'أدخل رقم موبايل مصري صحيح (11 رقم)');
      if (password.length < 4) return err(400, 'كلمة المرور 4 أحرف/أرقام على الأقل');
      const users = getUsersList();
      if (users.some(u => u.phone === phone)) return err(409, 'هذا الرقم مسجل بالفعل — قم بتسجيل الدخول');
      const user = { id: Date.now(), name, phone, email: '', password, auth_provider: 'phone', created_at: nowStr() };
      users.unshift(user); saveJson(KEY_USERS, users);
      const tok = 'tok_' + Math.random().toString(36).slice(2) + Date.now().toString(36);
      const sess = getSessionsMap(); sess[tok] = user.id; saveJson(KEY_SESSIONS, sess);
      return ok({ ok: true, token: tok, user: { id: user.id, name, phone, auth_provider: 'phone' } });
    }
    if (method === 'POST' && path === '/api/auth/login') {
      const phone = String(body.phone || '').replace(/\s+/g, '');
      const password = String(body.password || '').trim();
      const user = getUsersList().find(u => u.phone === phone && u.password === password);
      if (!user) return err(401, 'رقم الموبايل أو كلمة المرور غير صحيحة');
      const tok = 'tok_' + Math.random().toString(36).slice(2) + Date.now().toString(36);
      const sess = getSessionsMap(); sess[tok] = user.id; saveJson(KEY_SESSIONS, sess);
      return ok({ ok: true, token: tok, user: { id: user.id, name: user.name, phone: user.phone, email: user.email, auth_provider: user.auth_provider } });
    }
    if (method === 'POST' && path === '/api/auth/google') {
      const email = String(body.email || '').trim().toLowerCase();
      const name = String(body.name || '').trim() || email.split('@')[0];
      const phone = String(body.phone || '').replace(/\s+/g, '');
      if (!email.includes('@')) return err(400, 'يرجى إدخال بريد جوجل صحيح');
      if (!/^01[0125]\d{8}$/.test(phone)) return err(400, 'أدخل رقم موبايل مصري عليه واتساب (11 رقم)');
      const users = getUsersList();
      let user = users.find(u => u.email === email || u.phone === phone);
      if (!user) {
        user = { id: Date.now(), name, phone, email, password: '', auth_provider: 'google', created_at: nowStr() };
        users.unshift(user); saveJson(KEY_USERS, users);
      }
      const tok = 'tok_' + Math.random().toString(36).slice(2) + Date.now().toString(36);
      const sess = getSessionsMap(); sess[tok] = user.id; saveJson(KEY_SESSIONS, sess);
      return ok({ ok: true, token: tok, user: { id: user.id, name: user.name, phone: user.phone, email: user.email, auth_provider: 'google' } });
    }
    if (method === 'GET' && path === '/api/auth/me') {
      const uid = getSessionsMap()[token];
      const user = uid ? getUsersList().find(u => u.id === uid) : null;
      return ok({ ok: true, user: user ? { id: user.id, name: user.name, phone: user.phone, email: user.email, auth_provider: user.auth_provider } : null });
    }
    if (method === 'POST' && path === '/api/auth/logout') {
      const sess = getSessionsMap(); delete sess[token]; saveJson(KEY_SESSIONS, sess);
      return ok({ ok: true });
    }

    // My Orders
    if (method === 'GET' && path === '/api/my-orders') {
      const uid = getSessionsMap()[token];
      const user = uid ? getUsersList().find(u => u.id === uid) : null;
      if (!user) return err(401, 'يرجى تسجيل الدخول أولاً');
      const orders = getOrdersList();
      const mine = orders.filter(o => o.customer_id === user.id || o.customer_phone === user.phone)
        .sort((a, b) => b.id - a.id)
        .map(o => ({ ...o, queuePosition: computeQueuePos(orders, o.id) }));
      return ok({ ok: true, orders: mine });
    }

    // Create Order
    if (method === 'POST' && path === '/api/orders') {
      const srv = getServicesList().find(s => s.id === body.service_id && s.active !== 0);
      if (!srv) return err(400, 'الخدمة غير متاحة');
      if (!body.receipt_image || !String(body.receipt_image).startsWith('data:image/')) return err(400, 'صورة إيصال التحويل إلزامية!');
      const orders = getOrdersList();
      const uid = getSessionsMap()[token] || null;
      const code = 'FOX-' + Math.random().toString(16).slice(2, 8).toUpperCase();
      const newOrder = {
        id: Date.now(),
        order_code: code,
        customer_id: uid,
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
      orders.push(newOrder);
      saveJson(KEY_ORDERS, orders);
      const q = computeQueue(orders);
      return ok({
        ok: true,
        order_code: code,
        queuePosition: computeQueuePos(orders, newOrder.id),
        totalWaiting: q.totalWaiting,
        receiptUrl: 'مرفق مع الطلب — يرجى إرسال صورة الإيصال أيضاً في الشات للتأكيد الفوري',
        status: 'pending'
      });
    }

    // Public Track
    if (method === 'GET' && path.startsWith('/api/orders/track/')) {
      const code = decodeURIComponent(path.replace('/api/orders/track/', '')).trim().toUpperCase();
      const orders = getOrdersList();
      const o = orders.find(x => x.order_code === code);
      if (!o) return err(404, 'رقم الطلب غير موجود — تأكد من الكود');
      return ok({ ok: true, order: { ...o, queuePosition: computeQueuePos(orders, o.id) } });
    }

    // ===== ADMIN ROUTES (for /fox-online-control/) =====
    if (method === 'POST' && path === '/api/admin/login') {
      if (String(body.pin || '').trim() !== ADMIN_PIN) return err(401, 'الرمز السري غير صحيح');
      return ok({ ok: true });
    }
    if (path.startsWith('/api/admin/')) {
      if (pin !== ADMIN_PIN) return err(401, 'غير مصرح');

      if (method === 'GET' && path === '/api/admin/orders') {
        const orders = getOrdersList();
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
        const id = Number(path.split('/').pop());
        const orders = getOrdersList();
        const o = orders.find(x => x.id === id);
        if (o) { o.status = body.status || o.status; o.admin_notes = body.admin_notes ?? o.admin_notes; o.updated_at = nowStr(); saveJson(KEY_ORDERS, orders); }
        return ok({ ok: true, queue: computeQueue(orders) });
      }
      if (method === 'DELETE' && path.startsWith('/api/admin/orders/')) {
        const id = Number(path.split('/').pop());
        const orders = getOrdersList().filter(x => x.id !== id);
        saveJson(KEY_ORDERS, orders);
        return ok({ ok: true, queue: computeQueue(orders) });
      }
      if (method === 'GET' && path === '/api/admin/services') {
        return ok({ ok: true, services: getServicesList() });
      }
      if (method === 'POST' && path === '/api/admin/services') {
        const list = getServicesList();
        const id = 'srv-' + Date.now().toString(36);
        list.push({
          id,
          category: body.category || 'digital_egypt',
          dept_label: body.dept_label || 'قسم الخدمات الإلكترونية',
          name: body.name,
          fee: Number(body.fee || 0),
          duration: body.duration || '15 – 30 دقيقة',
          summary: body.summary || '',
          requirements: body.requirements || [],
          fields: body.fields || [
            { id: 'full_name', label: 'الاسم الرباعي كما في البطاقة', type: 'text', required: true },
            { id: 'national_id', label: 'الرقم القومي (14 رقم)', type: 'national_id', required: true },
            { id: 'details', label: 'تفاصيل الطلب', type: 'textarea', required: true }
          ],
          active: 1,
          sort_order: list.length + 1
        });
        saveJson(KEY_SERVICES, list);
        return ok({ ok: true, id });
      }
      if (method === 'PUT' && path.startsWith('/api/admin/services/')) {
        const id = decodeURIComponent(path.replace('/api/admin/services/', ''));
        const list = getServicesList();
        const s = list.find(x => x.id === id);
        if (s) {
          if (body.category !== undefined) s.category = body.category;
          if (body.dept_label !== undefined) s.dept_label = body.dept_label;
          if (body.name !== undefined) s.name = body.name;
          if (body.fee !== undefined) s.fee = Number(body.fee);
          if (body.duration !== undefined) s.duration = body.duration;
          if (body.summary !== undefined) s.summary = body.summary;
          if (body.requirements !== undefined) s.requirements = body.requirements;
          if (body.fields !== undefined) s.fields = body.fields;
          if (body.active !== undefined) s.active = body.active ? 1 : 0;
          saveJson(KEY_SERVICES, list);
        }
        return ok({ ok: true });
      }
      if (method === 'DELETE' && path.startsWith('/api/admin/services/')) {
        const id = decodeURIComponent(path.replace('/api/admin/services/', ''));
        saveJson(KEY_SERVICES, getServicesList().filter(x => x.id !== id));
        return ok({ ok: true });
      }
      if (method === 'GET' && path === '/api/admin/customers') {
        return ok({ ok: true, customers: getUsersList() });
      }
    }

    return err(404, 'Not found');
  }

  window.FOX_API = async function (url, opts = {}) {
    if (await hasBackend()) {
      const r = await fetch('.' + url, opts);
      const d = await r.json().catch(() => ({}));
      return { ok: r.ok, status: r.status, data: d };
    }
    return localHandle(url, opts);
  };
})();
