window.API_URL = window.API_URL || window.location.origin || "http://127.0.0.1:8000";

/* Palet alert untuk #pesanLogin (pakai kelas Tailwind, bukan warna inline) */
const KELAS_PESAN = {
    loading: "border-amber-200 bg-amber-50 text-amber-700",
    sukses: "border-brand-200 bg-brand-50 text-brand-700",
    gagal: "border-rose-200 bg-rose-50 text-rose-700",
};

/* Escape teks dari server sebelum masuk innerHTML */
function escapeHtml(teks) {
    return String(teks).replace(/[&<>"']/g, (karakter) => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
    })[karakter]);
}

function tampilPesan(tipe, isiHtml) {
    const pesanDiv = document.getElementById('pesanLogin');
    if (!pesanDiv) return;

    /* Bersihkan kelas palet dari tampilan sebelumnya */
    Object.values(KELAS_PESAN).forEach((kelas) => pesanDiv.classList.remove(...kelas.split(' ')));
    pesanDiv.classList.add(...KELAS_PESAN[tipe].split(' '));
    pesanDiv.classList.remove('hidden');
    pesanDiv.innerHTML = isiHtml;
}

function aturTombolLogin(memproses) {
    const tombol = document.getElementById('tombolLogin');
    const ikon = document.getElementById('ikonTombolLogin');
    const teks = document.getElementById('teksTombolLogin');

    if (tombol) tombol.disabled = memproses;
    if (ikon) ikon.className = memproses ? 'fa-solid fa-spinner fa-spin' : 'fa-solid fa-right-to-bracket';
    if (teks) teks.textContent = memproses ? 'Memverifikasi...' : 'Masuk ke Sistem';
}

function togglePassword() {
    const inputPassword = document.getElementById('password');
    const ikonMata = document.getElementById('ikonMata');
    const tombolMata = document.getElementById('tombolMata');
    if (!inputPassword) return;

    const tampilkan = inputPassword.type === 'password';
    inputPassword.type = tampilkan ? 'text' : 'password';
    if (ikonMata) ikonMata.className = tampilkan ? 'fa-solid fa-eye-slash text-sm' : 'fa-solid fa-eye text-sm';
    if (tombolMata) tombolMata.setAttribute('aria-label', tampilkan ? 'Sembunyikan password' : 'Tampilkan password');
    inputPassword.focus();
}

async function prosesLogin(event) {
    event.preventDefault();

    const username = document.getElementById('username').value.trim();
    const password = document.getElementById('password').value;

    tampilPesan('loading', '<i class="fa-solid fa-spinner fa-spin"></i> Memverifikasi akun...');
    aturTombolLogin(true);

    // Bersihkan sisa sesi lama (sebelum RBAC aktif) agar token/role/permission terisi bersih
    localStorage.removeItem('token_apotek');
    localStorage.removeItem('role_apotek');
    localStorage.removeItem('permissions_apotek');
    localStorage.removeItem('nama_apotek');
    localStorage.removeItem('nik_apotek');

    try {
        const response = await fetch(`${window.API_URL}/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username: username, password: password })
        });

        const result = await response.json();

        if (response.ok) {
            tampilPesan('sukses', '<i class="fa-solid fa-circle-check"></i> Login sukses! Mengalihkan...');

            localStorage.setItem('user_apotek', result.username);
            localStorage.setItem('nama_apotek', result.nama || result.username || '');
            localStorage.setItem('nik_apotek', result.nik || '');
            localStorage.setItem('token_apotek', result.token || '');
            localStorage.setItem('role_apotek', result.role || '');
            localStorage.setItem(
                'permissions_apotek',
                JSON.stringify(result.permissions || {})
            );

            setTimeout(() => {
                window.location.href = '/';
            }, 1000);
            return;
        }

        tampilPesan('gagal', `<i class="fa-solid fa-circle-xmark"></i> Gagal: ${escapeHtml(result.detail || 'Username atau password salah')}`);
        aturTombolLogin(false);
    } catch (error) {
        tampilPesan('gagal', '<i class="fa-solid fa-triangle-exclamation"></i> Error server: Pastikan API backend aktif!');
        aturTombolLogin(false);
    }
}
