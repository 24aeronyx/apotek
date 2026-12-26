window.API_URL = window.API_URL || window.location.origin || "http://127.0.0.1:8000";
let listPenggunaUser = [];
let listRoleUser = [];
let katalogMenuUser = {};
const UKURAN_HALAMAN_USER = 10;
const UKURAN_HALAMAN_LOG = 10;
const statePenggunaUser = { halaman: 1, total: 0, totalHalaman: 1, ukuran: UKURAN_HALAMAN_USER };
const stateLogAktivitas = { halaman: 1, total: 0, totalHalaman: 1, ukuran: UKURAN_HALAMAN_LOG };

function escUserHtml(nilai) {
    return String(nilai ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function setModalVisibilityUser(modalEl, show) {
    if (!modalEl) return;
    if (show) {
        modalEl.classList.remove("hidden");
        modalEl.classList.add("flex");
    } else {
        modalEl.classList.add("hidden");
        modalEl.classList.remove("flex");
    }
}

function tampilkanAlertUser(judul, pesan, tipe = "success") {
    const titleEl = document.getElementById("alertUserTitle");
    const msgEl = document.getElementById("alertUserMessage");
    const iconEl = document.getElementById("alertUserIcon");
    const modalEl = document.getElementById("modalAlertUser");

    if (titleEl) titleEl.textContent = judul;
    if (msgEl) msgEl.textContent = pesan;

    if (iconEl) {
        if (tipe === "success") {
            iconEl.className =
                "mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-2xl text-emerald-600";
            iconEl.innerHTML = '<i class="fa-solid fa-circle-check"></i>';
        } else if (tipe === "error") {
            iconEl.className =
                "mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-50 text-2xl text-rose-600";
            iconEl.innerHTML = '<i class="fa-solid fa-circle-exclamation"></i>';
        } else {
            iconEl.className =
                "mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-50 text-2xl text-sky-600";
            iconEl.innerHTML = '<i class="fa-solid fa-circle-info"></i>';
        }
    }

    setModalVisibilityUser(modalEl, true);
}

window.tutupModalAlertUser = function () {
    setModalVisibilityUser(document.getElementById("modalAlertUser"), false);
};

async function ambilDataUser(url, opsi = {}) {
    const response = await fetch(`${window.API_URL}${url}`, opsi);
    let data = null;
    try {
        data = await response.json();
    } catch (error) {
        data = null;
    }

    if (!response.ok) {
        let pesan = `Gagal memproses permintaan (HTTP ${response.status})`;
        const detail = data && data.detail;
        if (typeof detail === "string") {
            pesan = detail;
        } else if (Array.isArray(detail)) {
            pesan = detail
                .map(function (item) {
                    return (item && item.msg) || "Input tidak valid";
                })
                .join(", ");
        }
        throw new Error(pesan);
    }
    return data;
}

async function muatKatalogMenuUser() {
    try {
        const data = await ambilDataUser("/menu-akses");
        katalogMenuUser = (data && data.menu) || {};
    } catch (error) {
        console.error("Gagal memuat katalog menu:", error);
        katalogMenuUser = {};
    }
}

function ringkasMenuUser(permissions) {
    const perms = permissions || {};
    const aktif = Object.keys(katalogMenuUser).filter(function (key) {
        return Boolean(perms[key]);
    });
    if (aktif.length === 0) return "Belum ada menu yang diizinkan";
    return aktif
        .map(function (key) {
            return (katalogMenuUser[key] && katalogMenuUser[key].label) || key;
        })
        .join(", ");
}

window.muatManajemenUser = async function () {
    await muatKatalogMenuUser();
    await Promise.all([muatPenggunaUser(), muatRoleUser()]);
    await Promise.all([muatLogAktivitas(), muatInfoBackup()]);
    pasangFilterLogAktivitas();
};

function pasangFilterLogAktivitas() {
    const inputCari = document.getElementById("filterCariLog");
    const selectMenu = document.getElementById("filterMenuLog");
    if (!inputCari && !selectMenu) return;

    let timer = null;
    if (inputCari && inputCari.dataset.filterTerpasang !== "1") {
        inputCari.dataset.filterTerpasang = "1";
        inputCari.addEventListener("input", function () {
            clearTimeout(timer);
            timer = setTimeout(function () {
                window.muatLogAktivitas(1);
            }, 400);
        });
    }
    if (selectMenu && selectMenu.dataset.filterTerpasang !== "1") {
        selectMenu.dataset.filterTerpasang = "1";
        selectMenu.addEventListener("change", function () {
            window.muatLogAktivitas(1);
        });
    }
}

async function muatPenggunaUser(halaman = statePenggunaUser.halaman) {
    const tbody = document.querySelector("#tabelUser tbody");
    if (!tbody) return;

    const halamanTarget = Math.max(1, Number(halaman) || 1);
    const params = new URLSearchParams({
        halaman: String(halamanTarget),
        ukuran: String(statePenggunaUser.ukuran),
    });

    try {
        const data = await ambilDataUser(`/users?${params.toString()}`);
        const envelope = window.ambilEnvelopeHalaman(data, statePenggunaUser.ukuran);

        if (envelope.items.length === 0 && halamanTarget > envelope.totalHalaman) {
            return muatPenggunaUser(envelope.totalHalaman);
        }

        statePenggunaUser.halaman = envelope.halaman;
        statePenggunaUser.total = envelope.total;
        statePenggunaUser.totalHalaman = envelope.totalHalaman;
        statePenggunaUser.ukuran = envelope.ukuran;
        listPenggunaUser = envelope.items;

        renderTabelUser(listPenggunaUser);
        renderPaginationPenggunaUser();
        isiSelectRoleUser();
    } catch (error) {
        console.error("Gagal memuat pengguna:", error);
        tbody.innerHTML = `
            <tr>
                <td colspan="4" class="px-4 py-8 text-center font-medium text-rose-600">
                    Gagal memuat data pengguna: ${escUserHtml(error.message)}
                </td>
            </tr>
        `;
    }
}

function renderPaginationPenggunaUser() {
    if (typeof window.renderKontrolHalaman !== "function") return;
    window.renderKontrolHalaman({
        wadah: "paginationUser",
        halaman: statePenggunaUser.halaman,
        totalHalaman: statePenggunaUser.totalHalaman,
        total: statePenggunaUser.total,
        ukuran: statePenggunaUser.ukuran,
        satuan: "pengguna",
        onGanti: function (halamanBaru) {
            muatPenggunaUser(halamanBaru);
        },
        onGantiUkuran: function (ukuranBaru) {
            statePenggunaUser.ukuran = ukuranBaru;
            muatPenggunaUser(1);
        },
    });
}
function renderTabelUser(data) {
    const tbody = document.querySelector("#tabelUser tbody");
    if (!tbody) return;

    if (!Array.isArray(data) || data.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="4" class="px-4 py-8 text-center text-slate-400">
                    Belum ada pengguna terdaftar.
                </td>
            </tr>
        `;
        return;
    }

    tbody.innerHTML = data
        .map(function (user) {
            const badgeRole = user.role
                ? `
                    <span class="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700">
                        <i class="fa-solid fa-user-tag text-[10px]"></i>
                        ${escUserHtml(user.role)}
                    </span>
                `
                : `
                    <span class="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-500">
                        Tanpa role
                    </span>
                `;
            const sumber = user.sumber_akses === "role" ? "Izin dari role" : "Izin tersimpan";

            return `
                <tr class="hover:bg-emerald-50/40">
                    <td class="px-4 py-3.5 align-top">
                        <div class="font-semibold text-slate-800">${escUserHtml(user.nama || user.username)}</div>
                        <div class="text-[11px] text-slate-500">
                            NIK: ${escUserHtml(user.nik || "-")} &middot; @${escUserHtml(user.username)}
                        </div>
                        <div class="text-[11px] text-slate-400">${escUserHtml(sumber)}</div>
                    </td>
                    <td class="px-4 py-3.5 align-top">
                        ${badgeRole}
                    </td>
                    <td class="px-4 py-3.5 align-top text-[12.5px] leading-relaxed text-slate-500">
                        ${escUserHtml(ringkasMenuUser(user.permissions))}
                    </td>
                    <td class="px-4 py-3.5 align-top">
                        <div class="flex items-center justify-center gap-2">
                            <button
                                type="button"
                                title="Edit pengguna"
                                class="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 transition hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-700"
                                onclick="bukaModalEditUser(${user.id})"
                            >
                                <i class="fa-solid fa-pen-to-square"></i>
                            </button>
                            <button
                                type="button"
                                title="Hapus pengguna"
                                class="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 transition hover:border-rose-300 hover:bg-rose-50 hover:text-rose-600"
                                onclick="konfirmasiHapusUser(${user.id})"
                            >
                                <i class="fa-solid fa-trash"></i>
                            </button>
                        </div>
                    </td>
                </tr>
            `;
        })
        .join("");
}

function isiSelectRoleUser() {
    const select = document.getElementById("selectRoleUser");
    if (!select) return;

    const nilaiLama = select.value;
    select.innerHTML = "";

    const opsiKosong = document.createElement("option");
    opsiKosong.value = "";
    opsiKosong.textContent = "Tanpa role (pakai izin lama)";
    select.appendChild(opsiKosong);

    listRoleUser.forEach(function (role) {
        const opsi = document.createElement("option");
        opsi.value = String(role.id);
        opsi.textContent = role.nama_role;
        select.appendChild(opsi);
    });

    if (nilaiLama) select.value = nilaiLama;
}

function renderMatriksAksesUser(permissions) {
    const wadah = document.getElementById("matriksAksesRole");
    if (!wadah) return;

    const perms = permissions || {};
    const daftarKey = Object.keys(katalogMenuUser);

    if (daftarKey.length === 0) {
        wadah.innerHTML = "";
        const kosong = document.createElement("p");
        kosong.className = "text-xs text-slate-400";
        kosong.textContent = "Katalog menu belum tersedia.";
        wadah.appendChild(kosong);
        return;
    }

    wadah.innerHTML = daftarKey
        .map(function (key) {
            const info = katalogMenuUser[key] || {};
            const tercentang = perms[key] ? "checked" : "";
            return `
                <label class="flex cursor-pointer items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2.5 text-[13px] text-slate-700 transition hover:border-emerald-300 hover:bg-emerald-50/60">
                    <input
                        type="checkbox"
                        class="matriks-akses-user mt-0.5 h-4 w-4 cursor-pointer accent-emerald-600"
                        data-permission="${escUserHtml(key)}"
                        ${tercentang}
                    />
                    <span class="flex flex-col">
                        <span class="font-semibold text-slate-800">${escUserHtml(info.label || key)}</span>
                        <span class="text-[11px] text-slate-400">${escUserHtml(info.grup || "Menu")}</span>
                    </span>
                </label>
            `;
        })
        .join("");
}

function kumpulkanPermissionTercentang() {
    const hasil = {};
    Object.keys(katalogMenuUser).forEach(function (key) {
        hasil[key] = false;
    });

    document.querySelectorAll(".matriks-akses-user").forEach(function (kotak) {
        const key = kotak.getAttribute("data-permission");
        if (key) hasil[key] = Boolean(kotak.checked);
    });

    return hasil;
}
async function muatRoleUser() {
    const tbody = document.querySelector("#tabelRole tbody");
    if (!tbody) return;

    try {
        const data = await ambilDataUser("/roles");
        listRoleUser = Array.isArray(data) ? data : [];
        renderTabelRole(listRoleUser);
    } catch (error) {
        console.error("Gagal memuat role:", error);
        tbody.innerHTML = `
            <tr>
                <td colspan="4" class="px-4 py-8 text-center font-medium text-rose-600">
                    Gagal memuat data role: ${escUserHtml(error.message)}
                </td>
            </tr>
        `;
    }
}

function renderTabelRole(data) {
    const tbody = document.querySelector("#tabelRole tbody");
    if (!tbody) return;

    if (!Array.isArray(data) || data.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="4" class="px-4 py-8 text-center text-slate-400">
                    Belum ada role yang dibuat.
                </td>
            </tr>
        `;
        return;
    }

    tbody.innerHTML = data
        .map(function (role) {
            const perms = role.permissions || {};
            const jumlahMenu = Object.keys(perms).filter(function (key) {
                return Boolean(perms[key]);
            }).length;
            const dipakai = role.jumlah_pengguna || 0;

            return `
                <tr class="hover:bg-emerald-50/40">
                    <td class="px-4 py-3.5 align-top">
                        <div class="font-semibold text-slate-800">${escUserHtml(role.nama_role)}</div>
                        <div class="text-[11px] text-slate-400">
                            Dipakai ${dipakai} pengguna
                        </div>
                    </td>
                    <td class="px-4 py-3.5 align-top text-[13px] text-slate-600">
                        ${escUserHtml(role.deskripsi || "Belum ada deskripsi")}
                    </td>
                    <td class="px-4 py-3.5 align-top text-[12.5px] leading-relaxed text-slate-500">
                        <span class="inline-flex items-center rounded-full bg-sky-50 px-2.5 py-1 text-[11px] font-semibold text-sky-700">
                            ${jumlahMenu} menu aktif
                        </span>
                        <div class="mt-1.5">
                            ${escUserHtml(ringkasMenuUser(perms))}
                        </div>
                    </td>
                    <td class="px-4 py-3.5 align-top">
                        <div class="flex items-center justify-center gap-2">
                            <button
                                type="button"
                                title="Edit role"
                                class="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 transition hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-700"
                                onclick="bukaModalEditRole(${role.id})"
                            >
                                <i class="fa-solid fa-pen-to-square"></i>
                            </button>
                            <button
                                type="button"
                                title="Hapus role"
                                class="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 transition hover:border-rose-300 hover:bg-rose-50 hover:text-rose-600"
                                onclick="konfirmasiHapusRole(${role.id})"
                            >
                                <i class="fa-solid fa-trash"></i>
                            </button>
                        </div>
                    </td>
                </tr>
            `;
        })
        .join("");
}

window.bukaModalTambahUser = function () {
    const judul = document.getElementById("modalUserTitle");
    if (judul) judul.textContent = "Tambah Pengguna";

    const idInput = document.getElementById("userId");
    if (idInput) idInput.value = "";

    const usernameInput = document.getElementById("inputUsernameUser");
    if (usernameInput) usernameInput.value = "";

    const namaInput = document.getElementById("inputNamaUser");
    if (namaInput) namaInput.value = "";

    const nikInput = document.getElementById("inputNikUser");
    if (nikInput) nikInput.value = "";

    const passwordInput = document.getElementById("inputPasswordUser");
    if (passwordInput) passwordInput.value = "";

    const catatan = document.getElementById("catatanPasswordUser");
    if (catatan) catatan.textContent = "Password wajib diisi saat membuat pengguna baru.";

    isiSelectRoleUser();
    const select = document.getElementById("selectRoleUser");
    if (select) select.value = "";

    setModalVisibilityUser(document.getElementById("modalUser"), true);
    if (usernameInput) usernameInput.focus();
};

window.bukaModalEditUser = function (userId) {
    const user = listPenggunaUser.find(function (item) {
        return Number(item.id) === Number(userId);
    });
    if (!user) return;

    const judul = document.getElementById("modalUserTitle");
    if (judul) judul.textContent = "Edit Pengguna";

    const idInput = document.getElementById("userId");
    if (idInput) idInput.value = String(user.id);

    const usernameInput = document.getElementById("inputUsernameUser");
    if (usernameInput) usernameInput.value = user.username || "";

    const namaInput = document.getElementById("inputNamaUser");
    if (namaInput) namaInput.value = user.nama || "";

    const nikInput = document.getElementById("inputNikUser");
    if (nikInput) nikInput.value = user.nik || "";

    const passwordInput = document.getElementById("inputPasswordUser");
    if (passwordInput) passwordInput.value = "";

    const catatan = document.getElementById("catatanPasswordUser");
    if (catatan) catatan.textContent = "Kosongkan bila tidak ingin mengganti password.";

    isiSelectRoleUser();
    const select = document.getElementById("selectRoleUser");
    if (select) select.value = user.role_id ? String(user.role_id) : "";

    setModalVisibilityUser(document.getElementById("modalUser"), true);
};

window.tutupModalUser = function () {
    setModalVisibilityUser(document.getElementById("modalUser"), false);
};
window.simpanUser = async function (event) {
    event.preventDefault();

    const idInput = document.getElementById("userId");
    const usernameInput = document.getElementById("inputUsernameUser");
    const namaInput = document.getElementById("inputNamaUser");
    const nikInput = document.getElementById("inputNikUser");
    const passwordInput = document.getElementById("inputPasswordUser");
    const selectRole = document.getElementById("selectRoleUser");

    const idUser = idInput ? idInput.value.trim() : "";
    const username = usernameInput ? usernameInput.value.trim() : "";
    const nama = namaInput ? namaInput.value.trim() : "";
    const nik = nikInput ? nikInput.value.replace(/[\s.-]/g, "") : "";
    const password = passwordInput ? passwordInput.value : "";
    const roleId = selectRole && selectRole.value ? Number(selectRole.value) : null;

    if (!username) {
        tampilkanAlertUser("Data Belum Lengkap", "Username wajib diisi.", "error");
        return;
    }
    if (!nama) {
        tampilkanAlertUser("Data Belum Lengkap", "Nama lengkap wajib diisi.", "error");
        return;
    }
    if (!/^\d{8,20}$/.test(nik)) {
        tampilkanAlertUser(
            "NIK Tidak Valid",
            "NIK wajib berupa angka 8 sampai 20 digit.",
            "error",
        );
        return;
    }
    if (!idUser && password.trim().length < 3) {
        tampilkanAlertUser(
            "Data Belum Lengkap",
            "Password minimal 3 karakter untuk pengguna baru.",
            "error",
        );
        return;
    }
    if (password && password.trim().length < 3) {
        tampilkanAlertUser("Password Terlalu Pendek", "Password minimal 3 karakter.", "error");
        return;
    }

    const payload = { username: username, nama: nama, nik: nik, role_id: roleId };
    if (password) payload.password = password;

    try {
        await ambilDataUser(idUser ? `/users/${idUser}` : "/users", {
            method: idUser ? "PUT" : "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
        });
        tutupModalUser();
        tampilkanAlertUser(
            "Berhasil",
            idUser ? "Data pengguna berhasil diperbarui." : "Pengguna baru berhasil dibuat.",
            "success",
        );
        await window.muatManajemenUser();
    } catch (error) {
        tampilkanAlertUser("Gagal Menyimpan", error.message, "error");
    }
};

window.bukaModalTambahRole = function () {
    const judul = document.getElementById("modalRoleTitle");
    if (judul) judul.textContent = "Tambah Role";

    const idInput = document.getElementById("roleId");
    if (idInput) idInput.value = "";

    const namaInput = document.getElementById("inputNamaRole");
    if (namaInput) namaInput.value = "";

    const deskripsiInput = document.getElementById("inputDeskripsiRole");
    if (deskripsiInput) deskripsiInput.value = "";

    renderMatriksAksesUser({});
    setModalVisibilityUser(document.getElementById("modalRole"), true);
    if (namaInput) namaInput.focus();
};

window.bukaModalEditRole = function (roleId) {
    const role = listRoleUser.find(function (item) {
        return Number(item.id) === Number(roleId);
    });
    if (!role) return;

    const judul = document.getElementById("modalRoleTitle");
    if (judul) judul.textContent = "Edit Role";

    const idInput = document.getElementById("roleId");
    if (idInput) idInput.value = String(role.id);

    const namaInput = document.getElementById("inputNamaRole");
    if (namaInput) namaInput.value = role.nama_role || "";

    const deskripsiInput = document.getElementById("inputDeskripsiRole");
    if (deskripsiInput) deskripsiInput.value = role.deskripsi || "";

    renderMatriksAksesUser(role.permissions || {});
    setModalVisibilityUser(document.getElementById("modalRole"), true);
};

window.tutupModalRole = function () {
    setModalVisibilityUser(document.getElementById("modalRole"), false);
};

window.simpanRole = async function (event) {
    event.preventDefault();

    const idInput = document.getElementById("roleId");
    const namaInput = document.getElementById("inputNamaRole");
    const deskripsiInput = document.getElementById("inputDeskripsiRole");

    const roleId = idInput ? idInput.value.trim() : "";
    const namaRole = namaInput ? namaInput.value.trim() : "";
    const deskripsi = deskripsiInput ? deskripsiInput.value.trim() : "";

    if (!namaRole) {
        tampilkanAlertUser("Data Belum Lengkap", "Nama role wajib diisi.", "error");
        return;
    }

    const payload = {
        nama_role: namaRole,
        deskripsi: deskripsi,
        permissions: kumpulkanPermissionTercentang(),
    };

    try {
        await ambilDataUser(roleId ? `/roles/${roleId}` : "/roles", {
            method: roleId ? "PUT" : "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
        });
        tutupModalRole();
        tampilkanAlertUser(
            "Berhasil",
            roleId ? "Role berhasil diperbarui." : "Role baru berhasil dibuat.",
            "success",
        );
        await window.muatManajemenUser();
    } catch (error) {
        tampilkanAlertUser("Gagal Menyimpan", error.message, "error");
    }
};
function isiModalHapus(tipe, id, judul, pesan) {
    const tipeInput = document.getElementById("hapusTipe");
    const idInput = document.getElementById("hapusId");
    const judulEl = document.getElementById("hapusJudul");
    const pesanEl = document.getElementById("hapusPesan");

    if (tipeInput) tipeInput.value = tipe;
    if (idInput) idInput.value = String(id);
    if (judulEl) judulEl.textContent = judul;
    if (pesanEl) pesanEl.textContent = pesan;

    setModalVisibilityUser(document.getElementById("modalHapus"), true);
}

window.konfirmasiHapusUser = function (userId) {
    const user = listPenggunaUser.find(function (item) {
        return Number(item.id) === Number(userId);
    });
    if (!user) return;

    isiModalHapus(
        "user",
        user.id,
        "Hapus Pengguna",
        `Pengguna "${user.username}" beserta sesi loginnya akan dihapus permanen.`,
    );
};

window.konfirmasiHapusRole = function (roleId) {
    const role = listRoleUser.find(function (item) {
        return Number(item.id) === Number(roleId);
    });
    if (!role) return;

    isiModalHapus(
        "role",
        role.id,
        "Hapus Role",
        `Role "${role.nama_role}" akan dihapus permanen.`,
    );
};

window.tutupModalHapusUser = function () {
    setModalVisibilityUser(document.getElementById("modalHapus"), false);
};

/* --- Log Aktivitas --- */
function kelasBadgeAksi(aksi) {
    const nilai = String(aksi || "").toUpperCase();
    if (nilai === "LOGIN") return "bg-sky-50 text-sky-700";
    if (nilai === "BUAT" || nilai === "IMPORT") return "bg-emerald-50 text-emerald-700";
    if (nilai === "UBAH" || nilai === "BACKUP" || nilai === "UPLOAD") return "bg-amber-50 text-amber-700";
    if (nilai === "HAPUS") return "bg-rose-50 text-rose-700";
    return "bg-slate-100 text-slate-600";
}

function renderTabelLogAktivitas(data) {
    const tbody = document.querySelector("#tabelLogAktivitas tbody");
    if (!tbody) return;

    if (!Array.isArray(data) || data.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="5" class="px-4 py-8 text-center text-slate-400">
                    Belum ada aktivitas tercatat.
                </td>
            </tr>
        `;
        return;
    }

    tbody.innerHTML = data
        .map(function (log) {
            return `
                <tr class="hover:bg-emerald-50/40">
                    <td class="px-4 py-3.5 align-top text-[12.5px] text-slate-500">${escUserHtml(log.waktu || "-")}</td>
                    <td class="px-4 py-3.5 align-top">
                        <div class="font-semibold text-slate-800">${escUserHtml(log.aktor || "-")}</div>
                        <div class="text-[11px] text-slate-400">${escUserHtml(log.username || "-")}</div>
                    </td>
                    <td class="px-4 py-3.5 align-top">
                        <span class="inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-semibold ${kelasBadgeAksi(log.aksi)}">
                            ${escUserHtml(log.aksi || "-")}
                        </span>
                    </td>
                    <td class="px-4 py-3.5 align-top text-[12.5px] text-slate-600">${escUserHtml(log.menu || "-")}</td>
                    <td class="px-4 py-3.5 align-top text-[12.5px] leading-relaxed text-slate-600">
                        ${escUserHtml(log.detail || "-")}
                    </td>
                </tr>
            `;
        })
        .join("");
}

window.muatLogAktivitas = async function (halaman = stateLogAktivitas.halaman) {
    const tbody = document.querySelector("#tabelLogAktivitas tbody");
    if (!tbody) return;

    const cariEl = document.getElementById("filterCariLog");
    const menuEl = document.getElementById("filterMenuLog");
    const halamanTarget = Math.max(1, Number(halaman) || 1);
    const params = new URLSearchParams({
        halaman: String(halamanTarget),
        ukuran: String(stateLogAktivitas.ukuran),
    });
    if (menuEl && menuEl.value) params.set("menu", menuEl.value);
    if (cariEl && cariEl.value.trim()) params.set("cari", cariEl.value.trim());

    try {
        const data = await ambilDataUser(`/audit-log?${params.toString()}`);
        const envelope = window.ambilEnvelopeHalaman(data, stateLogAktivitas.ukuran);

        if (envelope.items.length === 0 && halamanTarget > envelope.totalHalaman) {
            return window.muatLogAktivitas(envelope.totalHalaman);
        }

        stateLogAktivitas.halaman = envelope.halaman;
        stateLogAktivitas.total = envelope.total;
        stateLogAktivitas.totalHalaman = envelope.totalHalaman;
        stateLogAktivitas.ukuran = envelope.ukuran;

        renderTabelLogAktivitas(envelope.items);
        renderPaginationLogAktivitas();
    } catch (error) {
        console.error("Gagal memuat log aktivitas:", error);
        tbody.innerHTML = `
            <tr>
                <td colspan="5" class="px-4 py-8 text-center font-medium text-rose-600">
                    Gagal memuat log aktivitas: ${escUserHtml(error.message)}
                </td>
            </tr>
        `;
    }
};

function renderPaginationLogAktivitas() {
    if (typeof window.renderKontrolHalaman !== "function") return;
    window.renderKontrolHalaman({
        wadah: "paginationLogAktivitas",
        halaman: stateLogAktivitas.halaman,
        totalHalaman: stateLogAktivitas.totalHalaman,
        total: stateLogAktivitas.total,
        ukuran: stateLogAktivitas.ukuran,
        satuan: "aktivitas",
        onGanti: function (halamanBaru) {
            window.muatLogAktivitas(halamanBaru);
        },
        onGantiUkuran: function (ukuranBaru) {
            stateLogAktivitas.ukuran = ukuranBaru;
            window.muatLogAktivitas(1);
        },
    });
}

window.eksekusiHapusUser = async function () {
    const tipeInput = document.getElementById("hapusTipe");
    const idInput = document.getElementById("hapusId");
    const tipe = tipeInput ? tipeInput.value : "";
    const id = idInput ? idInput.value : "";
    if (!id) return;

    const url = tipe === "role" ? `/roles/${id}` : `/users/${id}`;

    try {
        await ambilDataUser(url, { method: "DELETE" });
        tutupModalHapusUser();
        tampilkanAlertUser(
            "Berhasil",
            tipe === "role" ? "Role berhasil dihapus." : "Pengguna berhasil dihapus.",
            "success",
        );
        await window.muatManajemenUser();
    } catch (error) {
        tutupModalHapusUser();
        tampilkanAlertUser("Gagal Menghapus", error.message, "error");
    }
};

/* --- Backup Database --- */
function formatUkuranByte(ukuran) {
    const nilai = Number(ukuran || 0);
    if (nilai >= 1048576) return `${(nilai / 1048576).toFixed(2)} MB`;
    if (nilai >= 1024) return `${(nilai / 1024).toFixed(1)} KB`;
    return `${nilai} B`;
}

function renderTabelBackup(daftar) {
    const tbody = document.querySelector("#tabelBackup tbody");
    if (!tbody) return;

    if (!Array.isArray(daftar) || daftar.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="3" class="px-4 py-8 text-center text-slate-400">
                    Belum ada file backup di folder backup.
                </td>
            </tr>
        `;
        return;
    }

    tbody.innerHTML = daftar
        .map(function (berkas) {
            const namaBerkas = String(berkas.nama || "");
            return `
                <tr class="hover:bg-emerald-50/40">
                    <td class="px-4 py-3.5 align-top font-medium text-slate-700">
                        <button type="button" class="cursor-pointer text-emerald-700 underline-offset-2 hover:underline" onclick="unduhBackupDatabase('${encodeURIComponent(namaBerkas)}')">
                            <i class="fa-solid fa-download mr-1"></i>${escUserHtml(namaBerkas)}
                        </button>
                    </td>
                    <td class="px-4 py-3.5 align-top text-[12.5px] text-slate-500">${escUserHtml(berkas.waktu || "-")}</td>
                    <td class="px-4 py-3.5 align-top text-[12.5px] text-slate-500">${escUserHtml(formatUkuranByte(berkas.ukuran))}</td>
                </tr>
            `;
        })
        .join("");
}

/* Unduh file .sql lewat fetch (header Bearer dipasang otomatis oleh index.html) */
window.unduhBackupDatabase = async function (namaTerkode) {
    let namaBerkas = "";
    try {
        namaBerkas = decodeURIComponent(namaTerkode || "");
    } catch (error) {
        namaBerkas = String(namaTerkode || "");
    }
    if (!namaBerkas) return;

    try {
        const response = await fetch(
            `${window.API_URL}/backup-db/unduh/${encodeURIComponent(namaBerkas)}`,
        );

        if (!response.ok) {
            let pesan = `Gagal mengunduh file backup (HTTP ${response.status})`;
            try {
                const galat = await response.json();
                if (galat && typeof galat.detail === "string") pesan = galat.detail;
            } catch (error) {
                // Respons bukan JSON -> pakai pesan bawaan
            }
            throw new Error(pesan);
        }

        const blob = await response.blob();
        const url = URL.createObjectURL(blob);
        const tautan = document.createElement("a");
        tautan.href = url;
        tautan.download = namaBerkas;
        document.body.appendChild(tautan);
        tautan.click();
        document.body.removeChild(tautan);
        setTimeout(function () {
            URL.revokeObjectURL(url);
        }, 1000);
    } catch (error) {
        tampilkanAlertUser("Gagal Mengunduh", error.message, "error");
    }
};

window.muatInfoBackup = async function () {
    const tbody = document.querySelector("#tabelBackup tbody");
    try {
        const info = await ambilDataUser("/backup-info");
        const jadwalEl = document.getElementById("infoBackupJadwal");
        const terakhirEl = document.getElementById("infoBackupTerakhir");
        const jumlahEl = document.getElementById("infoBackupJumlah");

        if (jadwalEl) {
            jadwalEl.textContent = info.otomatis_aktif
                ? `Aktif tiap hari ${info.jam_otomatis}`
                : "Nonaktif";
        }
        if (terakhirEl) {
            terakhirEl.textContent = info.terakhir ? info.terakhir.waktu : "Belum ada";
        }
        if (jumlahEl) {
            jumlahEl.textContent = `${info.jumlah_file} file (maks ${info.simpan_maks})`;
        }
        renderTabelBackup(info.daftar || []);
    } catch (error) {
        console.error("Gagal memuat info backup:", error);
        if (tbody) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="3" class="px-4 py-8 text-center font-medium text-rose-600">
                        Gagal memuat daftar backup: ${escUserHtml(error.message)}
                    </td>
                </tr>
            `;
        }
    }
};

window.jalankanBackupDatabase = async function () {
    const tombol = document.getElementById("btnBackupDatabase");
    if (tombol) {
        tombol.disabled = true;
        tombol.classList.add("opacity-60");
    }
    try {
        const hasil = await ambilDataUser("/backup-db", { method: "POST" });
        const namaBerkas = hasil && hasil.backup ? hasil.backup.berkas : "";
        tampilkanAlertUser(
            "Backup Berhasil",
            `File backup berhasil dibuat${namaBerkas ? ": " + namaBerkas : "."}`,
            "success",
        );
        await Promise.all([muatInfoBackup(), muatLogAktivitas()]);
    } catch (error) {
        tampilkanAlertUser("Backup Gagal", error.message, "error");
    } finally {
        if (tombol) {
            tombol.disabled = false;
            tombol.classList.remove("opacity-60");
        }
    }
};