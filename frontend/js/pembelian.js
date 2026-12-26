window.API_URL = window.API_URL || window.location.origin || "http://127.0.0.1:8000";
let keranjangBeli = [];
let masterObatList = [];

function escPembelianHtml(nilai) {
    return String(nilai ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function setModalPembelianVisibility(show) {
    const modalEl = document.getElementById("modalAlertPembelian");
    if (!modalEl) return;
    if (show) {
        modalEl.classList.remove("hidden");
        modalEl.classList.add("flex");
    } else {
        modalEl.classList.add("hidden");
        modalEl.classList.remove("flex");
    }
}

// Fungsi helper penampil modal kustom
function tampilkanAlertPembelian(judul, pesan, tipe = "success") {
    const titleEl = document.getElementById("alertTitlePembelian");
    const msgEl = document.getElementById("alertMessagePembelian");
    const iconEl = document.getElementById("alertIconContainer");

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

    setModalPembelianVisibility(true);
}

window.tutupModalAlertPembelian = function () {
    setModalPembelianVisibility(false);
};

window.muatDropdownObat = async function () {
    try {
        const resSup = await fetch(`${window.API_URL}/suppliers`);
        if (resSup.ok) {
            const suppliers = await resSup.json();
            const selectSup = document.getElementById("selectSupplier");
            if (selectSup && Array.isArray(suppliers)) {
                selectSup.innerHTML = suppliers
                    .map(
                        (s) =>
                            `<option value="${Number(s.id)}">${escPembelianHtml(s.nama_supplier)}</option>`
                    )
                    .join("");
            }
        }

        const resObat = await fetch(`${window.API_URL}/obat`);
        if (resObat.ok) {
            const obatData = await resObat.json();
            masterObatList = Array.isArray(obatData) ? obatData : [];
        }
    } catch (e) {
        console.error("Gagal memuat data pembelian:", e);
    }
};

window.filterDropdownObat = function () {
    const keyword = (document.getElementById("inputCariObatBeli")?.value || "")
        .trim()
        .toLowerCase();
    const dropdown = document.getElementById("dropdownHasilObat");
    if (!dropdown) return;

    if (!keyword) {
        dropdown.classList.add("hidden");
        dropdown.innerHTML = "";
        return;
    }

    const filtered = masterObatList.filter((m) => {
        const nama = (m.nama || "").toLowerCase();
        const kategori = (m.kategori || "").toLowerCase();
        return nama.includes(keyword) || kategori.includes(keyword);
    });

    if (filtered.length === 0) {
        dropdown.innerHTML =
            '<div class="px-3.5 py-2.5 text-xs text-slate-400">Obat tidak ditemukan</div>';
        dropdown.classList.remove("hidden");
        return;
    }

    dropdown.innerHTML = filtered
        .map(
            (m) => `
            <button
                type="button"
                onclick="pilihObatFaktur(${Number(m.id)}, '${escPembelianHtml(m.nama)}')"
                class="flex w-full cursor-pointer items-center justify-between gap-2 border-b border-slate-100 px-3.5 py-2.5 text-left text-sm transition last:border-b-0 hover:bg-emerald-50/70"
            >
                <span class="font-semibold text-slate-900">${escPembelianHtml(m.nama)}</span>
                <span class="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500">${escPembelianHtml(m.kategori || "Umum")}</span>
            </button>
        `
        )
        .join("");
    dropdown.classList.remove("hidden");
};

window.pilihObatFaktur = function (id, nama) {
    const hiddenEl = document.getElementById("selectedMedicineId");
    const inputEl = document.getElementById("inputCariObatBeli");
    const dropdown = document.getElementById("dropdownHasilObat");

    if (hiddenEl) hiddenEl.value = id;
    if (inputEl) inputEl.value = nama;
    if (dropdown) dropdown.classList.add("hidden");
};

window.tambahItemKeranjangBeli = function () {
    const obatIdVal = document.getElementById("selectedMedicineId")?.value || "";
    const obatId = parseInt(obatIdVal, 10);
    const obatObj = masterObatList.find((m) => Number(m.id) === obatId);
    const nomorBatch = (document.getElementById("inputBatch")?.value || "").trim();
    const jumlah = parseInt(document.getElementById("inputJumlah")?.value || "0", 10);
    const hargaBeli = parseInt(
        document.getElementById("inputHargaBeli")?.value || "0",
        10
    );
    const tanggalEd = document.getElementById("inputEd")?.value || "";

    if (
        !obatObj ||
        !obatIdVal ||
        !nomorBatch ||
        !tanggalEd ||
        jumlah <= 0 ||
        hargaBeli <= 0
    ) {
        tampilkanAlertPembelian(
            "Peringatan",
            "Mohon pilih obat dari daftar pencarian, serta lengkapi Nomor Batch, Jumlah, Harga Beli, dan Tgl ED dengan benar!",
            "error"
        );
        return;
    }

    keranjangBeli.push({
        medicine_id: obatId,
        nama_obat: obatObj.nama,
        nomor_batch: nomorBatch,
        jumlah,
        harga_beli_satuan: hargaBeli,
        tanggal_kedaluwarsa: tanggalEd,
        subtotal: jumlah * hargaBeli,
    });

    renderDrafPembelian();

    // Reset kolom input obat setelah ditambah
    document.getElementById("selectedMedicineId").value = "";
    document.getElementById("inputCariObatBeli").value = "";
    document.getElementById("inputBatch").value = "";
    document.getElementById("inputJumlah").value = "1";
    document.getElementById("inputHargaBeli").value = "0";
    document.getElementById("inputEd").value = "";
};

function renderDrafPembelian() {
    const tbody = document.querySelector("#tabelDrafPembelian tbody");
    if (!tbody) return;

    if (keranjangBeli.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="7" class="px-4 py-8 text-center text-slate-400">
                    Belum ada item ditambahkan.
                </td>
            </tr>
        `;
        return;
    }

    tbody.innerHTML = keranjangBeli
        .map(
            (item, index) => `
            <tr class="transition hover:bg-slate-50/80">
                <td class="px-4 py-3 font-semibold text-slate-900">${escPembelianHtml(item.nama_obat)}</td>
                <td class="whitespace-nowrap px-4 py-3 font-mono text-xs text-slate-600">${escPembelianHtml(item.nomor_batch)}</td>
                <td class="whitespace-nowrap px-4 py-3 font-semibold text-slate-800">${Number(item.jumlah)}</td>
                <td class="whitespace-nowrap px-4 py-3 text-slate-600">Rp ${Number(item.harga_beli_satuan).toLocaleString("id-ID")}</td>
                <td class="whitespace-nowrap px-4 py-3 font-bold text-emerald-700">Rp ${Number(item.subtotal).toLocaleString("id-ID")}</td>
                <td class="whitespace-nowrap px-4 py-3 text-slate-600">${escPembelianHtml(item.tanggal_kedaluwarsa)}</td>
                <td class="whitespace-nowrap px-4 py-3 text-center">
                    <button
                        type="button"
                        onclick="hapusItemBeli(${index})"
                        class="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-700 transition hover:bg-rose-600 hover:text-white"
                        title="Hapus item"
                    >
                        <i class="fa-solid fa-trash text-xs"></i>
                    </button>
                </td>
            </tr>
        `
        )
        .join("");
}

window.hapusItemBeli = function (index) {
    keranjangBeli.splice(index, 1);
    renderDrafPembelian();
};

// Fungsi menghitung total termasuk diskon dan PPN
window.hitungGrandTotalFaktur = function () {
    const subtotalTotal = keranjangBeli.reduce(
        (sum, item) => sum + Number(item.subtotal || 0),
        0
    );
    const diskon = parseFloat(document.getElementById("diskonFaktur")?.value || "0") || 0;
    const setelahDiskon = Math.max(0, subtotalTotal - diskon);

    // Jika checkbox DICENTANG ("Harga Sudah Termasuk PPN"), maka harga sudah final (tidak ditambah 11%)
    // Jika TIDAK DICENTANG, maka ditambah PPN 11%
    const isSudahTermasukPpn = Boolean(document.getElementById("checkPpn")?.checked);
    return isSudahTermasukPpn ? setelahDiskon : setelahDiskon * 1.11;
};

window.prosesSimpanPembelian = async function () {
    if (keranjangBeli.length === 0) {
        tampilkanAlertPembelian(
            "Peringatan",
            "Keranjang pembelian masih kosong!",
            "error"
        );
        return;
    }

    const supplierEl = document.getElementById("selectSupplier");
    if (!supplierEl || !supplierEl.value) {
        tampilkanAlertPembelian(
            "Peringatan",
            "Silakan pilih supplier terlebih dahulu!",
            "error"
        );
        return;
    }

    const supplierId = parseInt(supplierEl.value, 10);
    const nomorFaktur = (document.getElementById("nomorFaktur")?.value || "").trim();
    const tanggalFaktur = document.getElementById("tanggalFaktur")?.value || "";
    const tanggalJatuhTempo =
        document.getElementById("tanggalJatuhTempo")?.value || "";
    const diskonFaktur =
        parseFloat(document.getElementById("diskonFaktur")?.value || "0") || 0;
    const termasukPpn = Boolean(document.getElementById("checkPpn")?.checked);

    if (!nomorFaktur || !tanggalFaktur) {
        tampilkanAlertPembelian(
            "Peringatan",
            "Nomor Faktur dan Tanggal Faktur Fisik wajib diisi!",
            "error"
        );
        return;
    }

    const userLogin = localStorage.getItem("user_apotek") || "Admin";

    const payload = {
        supplier_id: supplierId,
        nomor_faktur: nomorFaktur,
        tanggal_faktur: tanggalFaktur,
        tanggal_jatuh_tempo: tanggalJatuhTempo ? tanggalJatuhTempo : null,
        diskon_nominal: diskonFaktur,
        termasuk_ppn: termasukPpn,
        user_pembuat: userLogin,
        items: keranjangBeli,
    };

    try {
        const res = await fetch(`${window.API_URL}/pembelian`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
        });

        const result = await res.json().catch(() => ({}));
        if (res.ok) {
            tampilkanAlertPembelian(
                "Berhasil",
                "Faktur pembelian berhasil disimpan dan stok batch otomatis bertambah!",
                "success"
            );
            keranjangBeli = [];
            renderDrafPembelian();
            document.getElementById("nomorFaktur").value = "";
            document.getElementById("tanggalFaktur").value = "";
            document.getElementById("tanggalJatuhTempo").value = "";
            document.getElementById("diskonFaktur").value = "0";
            document.getElementById("checkPpn").checked = false;
        } else {
            const pesanError =
                typeof result.detail === "string"
                    ? result.detail
                    : "Terjadi kesalahan pada server.";
            tampilkanAlertPembelian("Gagal Menyimpan", pesanError, "error");
        }
    } catch (e) {
        console.error(e);
        tampilkanAlertPembelian(
            "Kesalahan Koneksi",
            "Gagal terhubung ke server backend.",
            "error"
        );
    }
};

document.addEventListener("click", (event) => {
    const dropdown = document.getElementById("dropdownHasilObat");
    const input = document.getElementById("inputCariObatBeli");
    if (!dropdown || dropdown.classList.contains("hidden")) return;
    if (!dropdown.contains(event.target) && event.target !== input) {
        dropdown.classList.add("hidden");
    }
});

window.muatDropdownObat();