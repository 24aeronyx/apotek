window.API_URL = window.API_URL || window.location.origin || "http://127.0.0.1:8000";
let listSupplier = [];
const UKURAN_HALAMAN_SUPPLIER = 10;
const stateSupplier = { halaman: 1, total: 0, totalHalaman: 1, ukuran: UKURAN_HALAMAN_SUPPLIER };
let timerCariSupplier = null;

function escSupplierHtml(nilai) {
    return String(nilai ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function setModalSupplierVisibility(modalEl, show) {
    if (!modalEl) return;
    if (show) {
        modalEl.classList.remove("hidden");
        modalEl.classList.add("flex");
    } else {
        modalEl.classList.add("hidden");
        modalEl.classList.remove("flex");
    }
}

// Fungsi helper modal kustom
function tampilkanAlertSupplier(judul, pesan, tipe = "success") {
    const titleEl = document.getElementById("alertSupplierTitle");
    const msgEl = document.getElementById("alertSupplierMessage");
    const iconEl = document.getElementById("alertSupplierIcon");
    const modalEl = document.getElementById("modalAlertSupplier");

    if (titleEl) titleEl.innerText = judul;
    if (msgEl) msgEl.innerText = pesan;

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

    setModalSupplierVisibility(modalEl, true);
}

window.tutupModalAlertSupplier = function () {
    setModalSupplierVisibility(document.getElementById("modalAlertSupplier"), false);
};

window.muatSupplier = async function (halaman = stateSupplier.halaman) {
    const tabel = document.querySelector("#tabelSupplier tbody");
    if (!tabel) return;

    const cari = (document.getElementById("inputCariSupplier")?.value || "").trim();
    const halamanTarget = Math.max(1, Number(halaman) || 1);
    const params = new URLSearchParams({
        halaman: String(halamanTarget),
        ukuran: String(stateSupplier.ukuran),
    });
    if (cari) params.set("cari", cari);

    try {
        const response = await fetch(`${window.API_URL}/suppliers?${params.toString()}`);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = await response.json();
        const envelope = window.ambilEnvelopeHalaman(data, stateSupplier.ukuran);

        if (envelope.items.length === 0 && halamanTarget > envelope.totalHalaman) {
            return window.muatSupplier(envelope.totalHalaman);
        }

        listSupplier = envelope.items;
        stateSupplier.halaman = envelope.halaman;
        stateSupplier.total = envelope.total;
        stateSupplier.totalHalaman = envelope.totalHalaman;
        stateSupplier.ukuran = envelope.ukuran;

        renderTabelSupplier(listSupplier);
        renderPaginationSupplier();
    } catch (error) {
        console.error("Gagal memuat supplier:", error);
        tabel.innerHTML = `
            <tr>
                <td colspan="5" class="px-4 py-8 text-center font-medium text-rose-600">
                    Gagal terhubung ke server backend.
                </td>
            </tr>
        `;
    }
};

function renderPaginationSupplier() {
    if (typeof window.renderKontrolHalaman !== "function") return;
    window.renderKontrolHalaman({
        wadah: "paginationSupplier",
        halaman: stateSupplier.halaman,
        totalHalaman: stateSupplier.totalHalaman,
        total: stateSupplier.total,
        ukuran: stateSupplier.ukuran,
        satuan: "supplier",
        onGanti: (halamanBaru) => window.muatSupplier(halamanBaru),
        onGantiUkuran: (ukuranBaru) => {
            stateSupplier.ukuran = ukuranBaru;
            window.muatSupplier(1);
        },
    });
}

function renderTabelSupplier(data) {
    const tbody = document.querySelector("#tabelSupplier tbody");
    if (!tbody) return;

    if (!Array.isArray(data) || data.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="5" class="px-4 py-8 text-center text-slate-400">
                    Belum ada data supplier tercatat.
                </td>
            </tr>
        `;
        return;
    }

    tbody.innerHTML = data
        .map((s) => {
            const namaEsc = escSupplierHtml(s.nama_supplier);
            const kontakEsc = escSupplierHtml(s.kontak || "");
            const teleponEsc = escSupplierHtml(s.telepon || "");
            const alamatEsc = escSupplierHtml(s.alamat || "");

            return `
                <tr class="transition hover:bg-slate-50/80">
                    <td class="px-4 py-3 font-semibold text-slate-900">${namaEsc}</td>
                    <td class="px-4 py-3 text-slate-600">${kontakEsc || "-"}</td>
                    <td class="whitespace-nowrap px-4 py-3 text-slate-600">${teleponEsc || "-"}</td>
                    <td class="px-4 py-3 text-slate-600">${alamatEsc || "-"}</td>
                    <td class="px-4 py-3 text-center">
                        <div class="inline-flex items-center justify-center gap-1.5">
                            <button
                                type="button"
                                onclick="editSupplier(${Number(s.id)}, '${namaEsc}', '${kontakEsc}', '${teleponEsc}', '${alamatEsc}')"
                                class="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-amber-200 bg-amber-50 text-amber-700 transition hover:bg-amber-100"
                                title="Edit"
                            >
                                <i class="fa-solid fa-pen text-xs"></i>
                            </button>
                            <button
                                type="button"
                                onclick="konfirmasiHapusSupplier(${Number(s.id)})"
                                class="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-700 transition hover:bg-rose-100"
                                title="Hapus"
                            >
                                <i class="fa-solid fa-trash text-xs"></i>
                            </button>
                        </div>
                    </td>
                </tr>
            `;
        })
        .join("");
}

window.filterSupplier = function () {
    if (timerCariSupplier) clearTimeout(timerCariSupplier);
    timerCariSupplier = setTimeout(() => {
        timerCariSupplier = null;
        window.muatSupplier(1);
    }, 350);
};

window.bukaModalTambahSupplier = function () {
    document.getElementById("modalSupplierTitle").innerText = "Tambah Supplier Baru";
    document.getElementById("supplierId").value = "";
    document.getElementById("namaSupplier").value = "";
    document.getElementById("kontakSupplier").value = "";
    document.getElementById("teleponSupplier").value = "";
    document.getElementById("alamatSupplier").value = "";
    setModalSupplierVisibility(document.getElementById("modalSupplier"), true);
};

window.editSupplier = function (id, nama, kontak, telepon, alamat) {
    document.getElementById("modalSupplierTitle").innerText = "Edit Data Supplier";
    document.getElementById("supplierId").value = id;
    document.getElementById("namaSupplier").value = nama;
    document.getElementById("kontakSupplier").value = kontak;
    document.getElementById("teleponSupplier").value = telepon;
    document.getElementById("alamatSupplier").value = alamat;
    setModalSupplierVisibility(document.getElementById("modalSupplier"), true);
};

window.tutupModalSupplier = function () {
    setModalSupplierVisibility(document.getElementById("modalSupplier"), false);
};

window.simpanSupplier = async function (event) {
    event.preventDefault();
    const id = document.getElementById("supplierId").value;
    const payload = {
        nama_supplier: document.getElementById("namaSupplier").value,
        kontak: document.getElementById("kontakSupplier").value,
        telepon: document.getElementById("teleponSupplier").value,
        alamat: document.getElementById("alamatSupplier").value,
    };

    let endpoint = `${window.API_URL}/suppliers`;
    let method = "POST";

    if (id) {
        endpoint = `${window.API_URL}/suppliers/${id}`;
        method = "PUT";
    }

    try {
        const response = await fetch(endpoint, {
            method,
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
        });

        if (response.ok) {
            tutupModalSupplier();
            muatSupplier();
            tampilkanAlertSupplier(
                "Berhasil",
                id
                    ? "Data supplier berhasil diperbarui!"
                    : "Supplier baru berhasil ditambahkan!",
                "success"
            );
        } else {
            const err = await response.json().catch(() => ({}));
            let pesanError =
                typeof err.detail === "string"
                    ? err.detail
                    : "Terjadi kesalahan pada server.";

            if (
                pesanError.toLowerCase().includes("duplicate") ||
                pesanError.toLowerCase().includes("already exists")
            ) {
                pesanError =
                    "Nama supplier atau PBF tersebut sudah terdaftar di sistem. Gunakan nama yang berbeda.";
            }

            tampilkanAlertSupplier("Gagal Menyimpan", pesanError, "error");
        }
    } catch (e) {
        tampilkanAlertSupplier(
            "Kesalahan Koneksi",
            "Gagal terhubung ke server backend.",
            "error"
        );
    }
};

window.konfirmasiHapusSupplier = function (id) {
    document.getElementById("supplierIdDihapus").value = id;
    setModalSupplierVisibility(document.getElementById("modalHapusSupplier"), true);
};

window.tutupModalHapusSupplier = function () {
    setModalSupplierVisibility(document.getElementById("modalHapusSupplier"), false);
};

window.eksekusiHapusSupplier = async function () {
    const id = document.getElementById("supplierIdDihapus").value;
    if (!id) return;
    tutupModalHapusSupplier();

    try {
        const response = await fetch(`${window.API_URL}/suppliers/${id}`, {
            method: "DELETE",
        });
        const result = await response.json().catch(() => ({}));

        if (response.ok) {
            muatSupplier();
            tampilkanAlertSupplier(
                "Berhasil",
                "Data supplier berhasil dihapus.",
                "success"
            );
        } else {
            tampilkanAlertSupplier(
                "Gagal Menghapus",
                typeof result.detail === "string"
                    ? result.detail
                    : "Supplier masih terikat dengan data pembelian/faktur aktif.",
                "error"
            );
        }
    } catch (e) {
        tampilkanAlertSupplier(
            "Kesalahan Koneksi",
            "Gagal terhubung ke server backend.",
            "error"
        );
    }
};

muatSupplier();