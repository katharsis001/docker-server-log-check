// ==================== ตัวแปรสถานะและการจัดการ Token ====================
const TOKEN_KEY = 'stock_token';
const USER_KEY = 'stock_user';

let cachedProducts = [];
let cachedCategories = [];

const loginSection = document.getElementById('login-section');
const appSection = document.getElementById('app-section');
const loginForm = document.getElementById('login-form');
const loginError = document.getElementById('login-error');
const currentUserBadge = document.getElementById('current-user-badge');
const logoutBtn = document.getElementById('logout-btn');

const lowStockBanner = document.getElementById('low-stock-banner');
const lowStockCount = document.getElementById('low-stock-count');
const lowStockList = document.getElementById('low-stock-list');

const searchInput = document.getElementById('search-input');
const lowStockFilter = document.getElementById('low-stock-filter');
const refreshBtn = document.getElementById('refresh-btn');
const productsTbody = document.getElementById('products-tbody');
const productTotal = document.getElementById('product-total');
const movementsTbody = document.getElementById('movements-tbody');

// DOM ของหน้าต่าง Modal ทั้ง 3 ตัว
const movementModal = document.getElementById('movement-modal');
const movementForm = document.getElementById('movement-form');
const movementError = document.getElementById('movement-error');

const productModal = document.getElementById('product-modal');
const productForm = document.getElementById('product-form');
const productError = document.getElementById('product-error');
const productCategorySelect = document.getElementById('product-category');

const categoryModal = document.getElementById('category-modal');
const categoryForm = document.getElementById('category-form');
const categoryError = document.getElementById('category-error');

// ฟังก์ชันป้องกัน XSS (แปลงอักขระพิเศษก่อนนำไปแสดงผลบน HTML)
function escapeHtml(text) {
  if (text === null || text === undefined) return '';
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function formatDateTime(isoString) {
  if (!isoString) return '-';
  const d = new Date(isoString);
  return d.toLocaleString('th-TH', {
    dateStyle: 'short',
    timeStyle: 'short'
  });
}

function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}

// ฟังก์ชันตัวช่วยเรียก API พร้อมแนบ Bearer Token อัตโนมัติ
async function apiFetch(url, options = {}) {
  const token = getToken();
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {})
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(url, { ...options, headers });

  if (response.status === 401 && url !== '/api/auth/login') {
    handleLogout();
    throw new Error('เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่');
  }

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || 'เกิดข้อผิดพลาดในการเชื่อมต่อ API');
  }
  return data;
}

// ==================== ระบบ Login & Logout ====================
loginForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  loginError.classList.add('hidden');

  const username = document.getElementById('username').value.trim();
  const password = document.getElementById('password').value;

  try {
    const data = await apiFetch('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password })
    });

    localStorage.setItem(TOKEN_KEY, data.token);
    localStorage.setItem(USER_KEY, JSON.stringify(data.user));

    loginForm.reset();
    showDashboard();
  } catch (error) {
    loginError.textContent = error.message;
    loginError.classList.remove('hidden');
  }
});

function handleLogout() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
  appSection.classList.add('hidden');
  loginSection.classList.remove('hidden');
}

logoutBtn.addEventListener('click', handleLogout);

// ==================== โหลดข้อมูลแดชบอร์ดทั้งหมด ====================
async function loadCategories() {
  try {
    cachedCategories = await apiFetch('/api/categories');
    productCategorySelect.innerHTML =
      '<option value="">-- ไม่ระบุหมวดหมู่ --</option>' +
      cachedCategories
        .map((c) => `<option value="${c.id}">${escapeHtml(c.name)}</option>`)
        .join('');
  } catch (error) {
    console.error('Load categories error:', error.message);
  }
}

async function loadLowStockAlerts() {
  try {
    const data = await apiFetch('/api/products/low-stock');

    if (data.alert_count > 0) {
      lowStockCount.textContent = data.alert_count;
      lowStockList.textContent = data.items
        .map((item) => `${item.sku} ${item.name} (เหลือ ${item.quantity} ${item.unit} / ขั้นต่ำ ${item.min_stock})`)
        .join(' • ');
      lowStockBanner.classList.remove('hidden');
    } else {
      lowStockBanner.classList.add('hidden');
    }
  } catch (error) {
    console.error('Alert load error:', error.message);
  }
}

async function loadProducts() {
  const search = searchInput.value.trim();
  const onlyLow = lowStockFilter.checked;

  const params = new URLSearchParams();
  if (search) params.set('search', search);
  if (onlyLow) params.set('lowStock', 'true');

  try {
    const products = await apiFetch(`/api/products?${params.toString()}`);
    cachedProducts = products;
    productTotal.textContent = `ทั้งหมด ${products.length} รายการ`;

    if (products.length === 0) {
      productsTbody.innerHTML =
        '<tr><td colspan="7" class="text-center muted-text">ไม่พบรายการสินค้าที่ค้นหา</td></tr>';
      return;
    }

    productsTbody.innerHTML = products
      .map((p) => {
        const statusBadge = p.is_low_stock
          ? '<span class="badge badge-low">สต็อกต่ำ!</span>'
          : '<span class="badge badge-ok">ปกติ</span>';

        return `
          <tr>
            <td><strong>${escapeHtml(p.sku)}</strong></td>
            <td>${escapeHtml(p.name)}</td>
            <td>${escapeHtml(p.category_name || '-')}</td>
            <td class="text-right"><strong>${p.quantity}</strong> ${escapeHtml(p.unit)}</td>
            <td class="text-right">${p.min_stock} ${escapeHtml(p.unit)}</td>
            <td class="text-center">${statusBadge}</td>
            <td class="text-center">
              <div class="action-group">
                <button class="btn btn-sm btn-success" data-action="in" data-id="${p.id}">+ รับเข้า</button>
                <button class="btn btn-sm btn-warning" data-action="out" data-id="${p.id}">- เบิกออก</button>
                <button class="btn btn-sm btn-outline" data-action="edit" data-id="${p.id}">แก้ไข</button>
                <button class="btn btn-sm btn-danger-outline" data-action="delete" data-id="${p.id}">ลบ</button>
              </div>
            </td>
          </tr>
        `;
      })
      .join('');
  } catch (error) {
    productsTbody.innerHTML = `<tr><td colspan="7" class="text-center muted-text">${escapeHtml(error.message)}</td></tr>`;
  }
}

async function loadMovements() {
  try {
    const movements = await apiFetch('/api/movements');

    if (movements.length === 0) {
      movementsTbody.innerHTML =
        '<tr><td colspan="6" class="text-center muted-text">ยังไม่มีประวัติการทำรายการ</td></tr>';
      return;
    }

    movementsTbody.innerHTML = movements
      .map((m) => {
        const typeBadge =
          m.movement_type === 'IN'
            ? '<span class="badge badge-in">รับเข้า (IN)</span>'
            : '<span class="badge badge-out">เบิกออก (OUT)</span>';
        const sign = m.movement_type === 'IN' ? '+' : '-';

        return `
          <tr>
            <td>${escapeHtml(formatDateTime(m.created_at))}</td>
            <td class="text-center">${typeBadge}</td>
            <td><strong>${escapeHtml(m.sku)}</strong> — ${escapeHtml(m.product_name)}</td>
            <td class="text-right"><strong>${sign}${m.quantity}</strong> ${escapeHtml(m.unit)}</td>
            <td>${escapeHtml(m.performed_by || '-')}</td>
            <td>${escapeHtml(m.note || '-')}</td>
          </tr>
        `;
      })
      .join('');
  } catch (error) {
    movementsTbody.innerHTML = `<tr><td colspan="6" class="text-center muted-text">${escapeHtml(error.message)}</td></tr>`;
  }
}

async function refreshAllData() {
  await Promise.all([loadCategories(), loadLowStockAlerts(), loadProducts(), loadMovements()]);
}

function showDashboard() {
  const userJson = localStorage.getItem(USER_KEY);
  const user = userJson ? JSON.parse(userJson) : null;

  if (!getToken() || !user) {
    handleLogout();
    return;
  }

  currentUserBadge.textContent = `👤 ${user.username} (${user.role})`;
  loginSection.classList.add('hidden');
  appSection.classList.remove('hidden');

  refreshAllData();
}

// ==================== จัดการเปิด-ปิดหน้าต่าง Modal ====================
document.querySelectorAll('[data-close-modal]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const modalId = btn.getAttribute('data-close-modal');
    document.getElementById(modalId).classList.add('hidden');
  });
});

// 1. เปิด Modal รับเข้า / เบิกออก หรือ แก้ไข / ลบ จากปุ่มในตาราง (Event Delegation)
productsTbody.addEventListener('click', async (event) => {
  const btn = event.target.closest('button[data-action]');
  if (!btn) return;

  const action = btn.getAttribute('data-action');
  const productId = Number(btn.getAttribute('data-id'));
  const product = cachedProducts.find((p) => p.id === productId);
  if (!product) return;

  if (action === 'in' || action === 'out') {
    const isStockIn = action === 'in';
    document.getElementById('movement-modal-title').textContent = isStockIn
      ? 'รับสินค้าเข้าคลัง (+ IN)'
      : 'เบิกสินค้าออกจากคลัง (- OUT)';
    document.getElementById('movement-product-info').textContent =
      `${product.sku} — ${product.name} (คงเหลือปัจจุบัน: ${product.quantity} ${product.unit})`;
    document.getElementById('movement-product-id').value = product.id;
    document.getElementById('movement-type').value = isStockIn ? 'IN' : 'OUT';
    document.getElementById('movement-qty').value = 1;
    document.getElementById('movement-note').value = '';

    const submitBtn = document.getElementById('movement-submit-btn');
    submitBtn.className = isStockIn ? 'btn btn-success' : 'btn btn-warning';
    submitBtn.textContent = isStockIn ? 'ยืนยันรับเข้า' : 'ยืนยันเบิกออก';

    movementError.classList.add('hidden');
    movementModal.classList.remove('hidden');
  } else if (action === 'edit') {
    document.getElementById('product-modal-title').textContent = 'แก้ไขข้อมูลสินค้า';
    document.getElementById('product-id').value = product.id;
    document.getElementById('product-sku').value = product.sku;
    document.getElementById('product-name').value = product.name;
    document.getElementById('product-unit').value = product.unit;
    document.getElementById('product-category').value = product.category_id || '';
    document.getElementById('product-min-stock').value = product.min_stock;
    // ซ่อนช่องยอดตั้งต้นตอนแก้ไข (เพราะการเปลี่ยนยอดต้องทำผ่านการรับเข้า-เบิกออกเท่านั้น)
    document.getElementById('initial-qty-group').classList.add('hidden');

    productError.classList.add('hidden');
    productModal.classList.remove('hidden');
  } else if (action === 'delete') {
    const confirmed = window.confirm(
      `ยืนยันการลบสินค้า "${product.sku} — ${product.name}" หรือไม่?\n(ประวัติการเคลื่อนไหวของสินค้านี้จะถูกลบไปด้วย)`
    );
    if (!confirmed) return;

    try {
      await apiFetch(`/api/products/${product.id}`, { method: 'DELETE' });
      await refreshAllData();
    } catch (error) {
      window.alert(error.message);
    }
  }
});

// บันทึกการรับเข้า / เบิกออก
movementForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  movementError.classList.add('hidden');

  const payload = {
    product_id: Number(document.getElementById('movement-product-id').value),
    movement_type: document.getElementById('movement-type').value,
    quantity: Number(document.getElementById('movement-qty').value),
    note: document.getElementById('movement-note').value.trim()
  };

  try {
    await apiFetch('/api/movements', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    movementModal.classList.add('hidden');
    await refreshAllData();
  } catch (error) {
    movementError.textContent = error.message;
    movementError.classList.remove('hidden');
  }
});

// 2. เปิด Modal เพิ่มสินค้าใหม่ และบันทึกเพิ่ม/แก้ไขสินค้า
document.getElementById('open-product-modal-btn').addEventListener('click', () => {
  productForm.reset();
  document.getElementById('product-modal-title').textContent = 'เพิ่มสินค้าใหม่';
  document.getElementById('product-id').value = '';
  document.getElementById('product-unit').value = 'ชิ้น';
  document.getElementById('product-qty').value = 0;
  document.getElementById('product-min-stock').value = 5;
  document.getElementById('initial-qty-group').classList.remove('hidden');

  productError.classList.add('hidden');
  productModal.classList.remove('hidden');
});

productForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  productError.classList.add('hidden');

  const editingId = document.getElementById('product-id').value;
  const payload = {
    sku: document.getElementById('product-sku').value.trim(),
    name: document.getElementById('product-name').value.trim(),
    category_id: document.getElementById('product-category').value || null,
    unit: document.getElementById('product-unit').value.trim(),
    min_stock: Number(document.getElementById('product-min-stock').value)
  };

  if (!editingId) {
    payload.quantity = Number(document.getElementById('product-qty').value);
  }

  try {
    if (editingId) {
      await apiFetch(`/api/products/${editingId}`, {
        method: 'PUT',
        body: JSON.stringify(payload)
      });
    } else {
      await apiFetch('/api/products', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
    }

    productModal.classList.add('hidden');
    await refreshAllData();
  } catch (error) {
    productError.textContent = error.message;
    productError.classList.remove('hidden');
  }
});

// 3. เปิด Modal เพิ่มหมวดหมู่ใหม่ และบันทึก
document.getElementById('open-category-modal-btn').addEventListener('click', () => {
  categoryForm.reset();
  categoryError.classList.add('hidden');
  categoryModal.classList.remove('hidden');
});

categoryForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  categoryError.classList.add('hidden');

  const payload = {
    name: document.getElementById('category-name').value.trim(),
    description: document.getElementById('category-desc').value.trim()
  };

  try {
    await apiFetch('/api/categories', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    categoryModal.classList.add('hidden');
    await loadCategories();
  } catch (error) {
    categoryError.textContent = error.message;
    categoryError.classList.remove('hidden');
  }
});

// ผูก Event ค้นหาและตัวกรอง
searchInput.addEventListener('input', loadProducts);
lowStockFilter.addEventListener('change', loadProducts);
refreshBtn.addEventListener('click', refreshAllData);

// เมื่อเปิดหน้าเว็บครั้งแรก เช็กว่าเคย Login ค้างไว้หรือไม่
if (getToken()) {
  showDashboard();
}
