window.API_URL = window.API_URL || window.location.origin || "http://127.0.0.1:8000";
let listMasterObat = [];

function escMasterHtml(nilai) {
    return String(nilai ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function setModalMasterVisibility(modalId, show) {
    const modal = document.getElementById(modalId);
    if (!modal) return;
    if (show) {
        modal.classList.remove("hidden");
        modal.classList.add("flex");
    } else {
        modal.classList.add("hidden");
        modal.classList.remove("flex");
    }
}

async function muatMasterObat() {
    const tabel = document.querySelector("#tabelMaster tbody");
    if (!tabel) return;

    try {
        const response = await fetch(`${window.API_URL}/obat`);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = await response.json();
        listMasterObat = Array.isArray(data) ? data : [];
        renderTabelMaster(listMasterObat);
    } catch (error) {
        console.error("Gagal memuat master obat:", error);
        tabel.innerHTML = `
            <tr>
                <td colspan="6" class="px-4 py-8 text-center font-medium text-rose-600">
                    Gagal terhubung ke server backend.
                </td>
            </tr>
        `;
    }
}

function renderTabelMaster(data) {
    const tbody = document.querySelector("#tabelMaster tbody");
    if (!tbody) return;

    if (!Array.isArray(data) || data.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="6" class="px-4 py-8 text-center text-slate-400">
                    Belum ada data di master obat.
                </td>
            </tr>
        `;
        return;
    }

    tbody.innerHTML = data
        .map((obat) => {
            const namaEsc = escMasterHtml(obat.nama);
            const kategoriEsc = escMasterHtml(obat.kategori || "Umum");
            const isActive = obat.is_active !== false;
            const totalStok = Number(obat.total_stok || 0);
            const hargaJual = Number(obat.harga_jual || 0);

            const gambarValid =
                obat.gambar &&
                String(obat.gambar).trim() !== "" &&
                obat.gambar !== "null" &&
                obat.gambar !== "undefined";

            const tampilanGambar = gambarValid
                ? `<img src="${escMasterHtml(obat.gambar)}" class="img-thumb mx-auto h-11 w-11 rounded-xl border border-slate-200 object-cover" alt="${namaEsc}" />`
                : `<div class="img-thumb mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-slate-100 text-slate-400"><i class="fa-solid fa-pills text-base"></i></div>`;

            const stokClass = totalStok > 0 ? "text-emerald-700" : "text-rose-600";
            const stokBadge = `<span class="inline-flex rounded-lg bg-slate-50 px-2.5 py-1 font-bold ${stokClass}">${totalStok}</span>`;

            const statusBadge = isActive
                ? `<span class="inline-flex rounded-full bg-sky-50 px-2 py-0.5 text-[10px] font-bold text-sky-700 ring-1 ring-inset ring-sky-200/80">Aktif</span>`
                : `<span class="inline-flex rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-500 ring-1 ring-inset ring-slate-200/80">Non-Aktif</span>`;

            const batchesJSON = encodeURIComponent(JSON.stringify(obat.batches || []));

            return `
                <tr class="transition hover:bg-slate-50/80">
                    <td class="px-4 py-3 text-center">${tampilanGambar}</td>
                    <td class="px-4 py-3">
                        <div class="flex flex-wrap items-center gap-2">
                            <strong class="font-semibold text-slate-900">${namaEsc}</strong>
                            ${statusBadge}
                        </div>
                    </td>
                    <td class="px-4 py-3 text-slate-600">${kategoriEsc}</td>
                    <td class="whitespace-nowrap px-4 py-3 text-right font-semibold text-slate-800">Rp ${hargaJual.toLocaleString("id-ID")}</td>
                    <td class="whitespace-nowrap px-4 py-3 text-center">${stokBadge}</td>
                    <td class="whitespace-nowrap px-4 py-3 text-center">
                        <div class="inline-flex items-center justify-center gap-1.5">
                            <button
                                type="button"
                                onclick="bukaModalBatch('${namaEsc}', '${batchesJSON}')"
                                class="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-sky-200 bg-sky-50 text-sky-700 transition hover:bg-sky-600 hover:text-white"
                                title="Pantau Batch & Expired"
                            >
                                <i class="fa-solid fa-eye text-xs"></i>
                            </button>
                            <button
                                type="button"
                                onclick="editMaster(${Number(obat.id)}, '${namaEsc}', '${kategoriEsc}', ${hargaJual}, ${isActive})"
                                class="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-amber-200 bg-amber-50 text-amber-700 transition hover:bg-amber-500 hover:text-white"
                                title="Edit"
                            >
                                <i class="fa-solid fa-pen text-xs"></i>
                            </button>
                            <button
                                type="button"
                                onclick="hapusMasterObat(${Number(obat.id)})"
                                class="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-700 transition hover:bg-rose-600 hover:text-white"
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

// Fungsi untuk membuka modal rincian batch obat tertentu
function bukaModalBatch(namaObat, batchesJSON) {
    const judulEl = document.getElementById("judulDetailBatch");
    if (judulEl) {
        judulEl.innerHTML = `<i class="fa-solid fa-layer-group text-emerald-600"></i> Rincian Batch: ${escMasterHtml(namaObat)}`;
    }

    let batches = [];
    try {
        batches = JSON.parse(decodeURIComponent(batchesJSON));
    } catch {
        batches = [];
    }

    const tbody = document.querySelector("#tabelRincianBatch tbody");
    if (!tbody) return;

    if (!Array.isArray(batches) || batches.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="4" class="px-4 py-6 text-center text-slate-400">
                    Belum ada stok batch yang masuk untuk obat ini.
                </td>
            </tr>
        `;
    } else {
        tbody.innerHTML = batches
            .map(
                (b) => `
                <tr class="transition hover:bg-slate-50/70">
                    <td class="whitespace-nowrap px-4 py-3 font-mono font-semibold text-slate-900">#${escMasterHtml(b.nomor_batch || "-")}</td>
                    <td class="whitespace-nowrap px-4 py-3 text-center font-bold text-emerald-700">${Number(b.jumlah_stok || 0)} Unit</td>
                    <td class="whitespace-nowrap px-4 py-3 text-right text-slate-700">Rp ${Number(b.harga_beli || 0).toLocaleString("id-ID")}</td>
                    <td class="whitespace-nowrap px-4 py-3">
                        <span class="inline-flex items-center gap-1.5 rounded-lg bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700 ring-1 ring-inset ring-rose-200/80">
                            <i class="fa-regular fa-calendar-days"></i> ${escMasterHtml(b.tanggal_kedaluwarsa || "-")}
                        </span>
                    </td>
                </tr>
            `
            )
            .join("");
    }

    setModalMasterVisibility("modalBatch", true);
}

function tutupModalBatch() {
    setModalMasterVisibility("modalBatch", false);
}

function hapusMasterObat(id) {
    document.getElementById("idObatDihapus").value = id;
    setModalMasterVisibility("modalHapus", true);
}

function tampilkanAlert(judul, pesan, tipe = "success") {
    document.getElementById("alertTitle").innerText = judul;
    document.getElementById("alertMessage").innerText = pesan;

    const iconContainer = document.getElementById("masterAlertIcon");
    if (iconContainer) {
        if (tipe === "success") {
            iconContainer.className =
                "mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-2xl text-emerald-600";
            iconContainer.innerHTML = '<i class="fa-solid fa-circle-check"></i>';
        } else if (tipe === "info") {
            iconContainer.className =
                "mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-50 text-2xl text-sky-600";
            iconContainer.innerHTML = '<i class="fa-solid fa-circle-info"></i>';
        } else {
            iconContainer.className =
                "mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50 text-2xl text-amber-600";
            iconContainer.innerHTML = '<i class="fa-solid fa-circle-exclamation"></i>';
        }
    }

    setModalMasterVisibility("modalAlert", true);
}

function tutupModalAlert() {
    setModalMasterVisibility("modalAlert", false);
}

async function eksekusiHapus() {
    const id = document.getElementById("idObatDihapus").value;
    if (!id) return;
    tutupModalHapus();

    try {
        const response = await fetch(`${window.API_URL}/obat/${id}`, { method: "DELETE" });
        const result = await response.json().catch(() => ({}));
        if (response.ok) {
            muatMasterObat();
        } else {
            tampilkanAlert(
                "Gagal Menghapus",
                typeof result.detail === "string"
                    ? result.detail
                    : "Obat masih terikat dengan data batch atau transaksi.",
                "error"
            );
        }
    } catch (error) {
        tampilkanAlert("Kesalahan Koneksi", "Gagal terhubung ke server backend!", "error");
    }
}

function tutupModalHapus() {
    setModalMasterVisibility("modalHapus", false);
}

function filterMaster() {
    const keyword = (document.getElementById("inputCari")?.value || "")
        .trim()
        .toLowerCase();
    const filtered = listMasterObat.filter((o) => {
        const nama = (o.nama || "").toLowerCase();
        const kategori = (o.kategori || "").toLowerCase();
        return nama.includes(keyword) || kategori.includes(keyword);
    });
    renderTabelMaster(filtered);
}

function bukaModalTambah() {
    document.getElementById("modalTitle").innerText = "Tambah Obat Baru";
    document.getElementById("obatId").value = "";
    document.getElementById("namaObat").value = "";
    document.getElementById("kategoriObat").value = "Umum";
    document.getElementById("hargaJual").value = "0";
    document.getElementById("fileGambar").value = "";
    document.getElementById("statusAktif").checked = true;
    setModalMasterVisibility("modalMaster", true);
}

function editMaster(id, nama, kategori, harga, isActive = true) {
    document.getElementById("modalTitle").innerText = "Edit Master Obat";
    document.getElementById("obatId").value = id;
    document.getElementById("namaObat").value = nama;
    document.getElementById("kategoriObat").value = kategori;
    document.getElementById("hargaJual").value = harga;
    document.getElementById("fileGambar").value = "";
    document.getElementById("statusAktif").checked = Boolean(isActive);
    setModalMasterVisibility("modalMaster", true);
}

function tutupModal() {
    setModalMasterVisibility("modalMaster", false);
}

async function simpanMasterObat(event) {
    event.preventDefault();
    const id = document.getElementById("obatId").value;
    const nama = (document.getElementById("namaObat").value || "").trim();
    const kategori = (document.getElementById("kategoriObat").value || "").trim();
    const harga_jual = parseInt(document.getElementById("hargaJual").value, 10) || 0;
    const is_active = Boolean(document.getElementById("statusAktif").checked);
    const fileInput = document.getElementById("fileGambar");

    let urlGambarFinal = "";
    if (fileInput && fileInput.files.length > 0) {
        const formData = new FormData();
        formData.append("file", fileInput.files[0]);
        const uploadRes = await fetch(`${window.API_URL}/upload-gambar`, {
            method: "POST",
            body: formData,
        });
        const uploadResJson = await uploadRes.json().catch(() => ({}));
        if (uploadRes.ok) {
            urlGambarFinal = uploadResJson.url_gambar || "";
        }
    }

    if (id) {
        const dataLama = listMasterObat.find((o) => String(o.id) === String(id));
        if (dataLama) {
            const isNamaSama = dataLama.nama === nama;
            const isKategoriSama = dataLama.kategori === kategori;
            const isHargaSama = Number(dataLama.harga_jual || 0) === harga_jual;
            const isStatusSama = (dataLama.is_active !== false) === is_active;
            const isGambarSama = !urlGambarFinal;

            if (isNamaSama && isKategoriSama && isHargaSama && isStatusSama && isGambarSama) {
                tutupModal();
                tampilkanAlert("Informasi", "Tidak ada perubahan data yang disimpan.", "info");
                return;
            }
        }
    }

    const payload = {
        nama,
        kategori,
        harga_jual,
        is_active,
        ...(urlGambarFinal && { gambar: urlGambarFinal }),
    };

    const endpoint = id ? `${window.API_URL}/obat/${id}` : `${window.API_URL}/obat`;
    const method = id ? "PUT" : "POST";

    try {
        const response = await fetch(endpoint, {
            method,
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
        });

        if (response.ok) {
            tutupModal();
            muatMasterObat();
            tampilkanAlert(
                "Berhasil",
                id
                    ? "Data master obat berhasil diperbarui!"
                    : "Obat baru berhasil ditambahkan!",
                "success"
            );
        } else {
            const errJson = await response.json().catch(() => ({}));
            tampilkanAlert(
                "Gagal Menyimpan",
                typeof errJson.detail === "string"
                    ? errJson.detail
                    : "Terjadi kesalahan saat menyimpan data.",
                "error"
            );
        }
    } catch (error) {
        console.error("Error simpan master:", error);
        tampilkanAlert("Kesalahan Koneksi", "Gagal terhubung ke server backend!", "error");
    }
}