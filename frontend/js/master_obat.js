window.API_URL = window.API_URL || window.location.origin || "http://127.0.0.1:8000";
let listMasterObat = [];
const UKURAN_HALAMAN_MASTER = 10;
const stateMasterObat = { halaman: 1, total: 0, totalHalaman: 1, ukuran: UKURAN_HALAMAN_MASTER, cari: "" };
let timerCariMaster = null;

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

async function muatMasterObat(halaman = stateMasterObat.halaman) {
    const tabel = document.querySelector("#tabelMaster tbody");
    if (!tabel) return;

    const cari = (document.getElementById("inputCari")?.value || "").trim();
    const halamanTarget = Math.max(1, Number(halaman) || 1);
    const params = new URLSearchParams({
        halaman: String(halamanTarget),
        ukuran: String(stateMasterObat.ukuran),
    });
    if (cari) params.set("cari", cari);

    try {
        const response = await fetch(`${window.API_URL}/obat?${params.toString()}`);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = await response.json();
        const envelope = window.ambilEnvelopeHalaman(data, stateMasterObat.ukuran);

        // Halaman aktif bisa jadi sudah kosong (mis. setelah hapus data terakhir) -> mundur
        if (envelope.items.length === 0 && halamanTarget > envelope.totalHalaman) {
            return muatMasterObat(envelope.totalHalaman);
        }

        listMasterObat = envelope.items;
        stateMasterObat.cari = cari;
        stateMasterObat.halaman = envelope.halaman;
        stateMasterObat.total = envelope.total;
        stateMasterObat.totalHalaman = envelope.totalHalaman;
        stateMasterObat.ukuran = envelope.ukuran;

        renderTabelMaster(listMasterObat);
        renderPaginationMaster();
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

function renderPaginationMaster() {
    if (typeof window.renderKontrolHalaman !== "function") return;
    window.renderKontrolHalaman({
        wadah: "paginationMaster",
        halaman: stateMasterObat.halaman,
        totalHalaman: stateMasterObat.totalHalaman,
        total: stateMasterObat.total,
        ukuran: stateMasterObat.ukuran,
        satuan: "obat",
        onGanti: (halamanBaru) => muatMasterObat(halamanBaru),
        onGantiUkuran: (ukuranBaru) => {
            stateMasterObat.ukuran = ukuranBaru;
            muatMasterObat(1);
        },
    });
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

/* --- Excel: template, export, import (insert-only) --- */
async function unduhBerkasExcel(url, namaCadangan) {
    try {
        const response = await fetch(`${window.API_URL}${url}`);
        if (!response.ok) {
            const hasil = await response.json().catch(() => ({}));
            throw new Error(
                typeof hasil.detail === "string" ? hasil.detail : `HTTP ${response.status}`,
            );
        }
        const blob = await response.blob();
        const disposisi = response.headers.get("Content-Disposition") || "";
        const cocok = /filename="?([^";]+)"?/.exec(disposisi);
        const namaBerkas = (cocok && cocok[1]) || namaCadangan;

        const urlBlob = URL.createObjectURL(blob);
        const tautan = document.createElement("a");
        tautan.href = urlBlob;
        tautan.download = namaBerkas;
        document.body.appendChild(tautan);
        tautan.click();
        tautan.remove();
        URL.revokeObjectURL(urlBlob);
    } catch (error) {
        tampilkanAlert("Gagal Mengunduh", error.message, "error");
    }
}

function unduhTemplateObatExcel() {
    return unduhBerkasExcel("/obat/template-excel", "template_master_obat.xlsx");
}

function exportObatExcel() {
    return unduhBerkasExcel("/obat/export-excel", "master_obat.xlsx");
}

function bukaModalImportObat() {
    const inputFile = document.getElementById("inputFileImportObat");
    if (inputFile) inputFile.value = "";
    const centang = document.getElementById("centangTambahBaruImport");
    if (centang) centang.checked = false;
    const kotak = document.getElementById("hasilPratinjauImport");
    if (kotak) {
        kotak.classList.add("hidden");
        kotak.innerHTML = "";
    }
    setModalMasterVisibility("modalImportObat", true);
}

function tutupModalImportObat() {
    setModalMasterVisibility("modalImportObat", false);
}

function ambilFileImportObat() {
    const inputFile = document.getElementById("inputFileImportObat");
    if (!inputFile || !inputFile.files || inputFile.files.length === 0) {
        tampilkanAlert("File Belum Dipilih", "Pilih file Excel (.xlsx) terlebih dahulu.", "error");
        return null;
    }
    return inputFile.files[0];
}

function kotakHasilImport() {
    const kotak = document.getElementById("hasilPratinjauImport");
    if (!kotak) return null;
    kotak.classList.remove("hidden");
    return kotak;
}

async function pratinjauImportObatExcel() {
    const berkas = ambilFileImportObat();
    if (!berkas) return;

    const formData = new FormData();
    formData.append("file", berkas);
    const kotak = kotakHasilImport();
    if (kotak) kotak.textContent = "Membaca file Excel...";

    try {
        const response = await fetch(`${window.API_URL}/obat/import-excel/pratinjau`, {
            method: "POST",
            body: formData,
        });
        const hasil = await response.json().catch(() => ({}));
        if (!response.ok) {
            throw new Error(
                typeof hasil.detail === "string" ? hasil.detail : `HTTP ${response.status}`,
            );
        }
        if (!kotak) return;

        let html = `
            <p class="font-semibold text-slate-800">Hasil Pratinjau</p>
            <ul class="mt-2 space-y-1">
                <li>Total baris data: <strong>${escMasterHtml(hasil.total_baris)}</strong></li>
                <li>Master obat saat ini: <strong>${escMasterHtml(hasil.jumlah_obat_awal)}</strong> data</li>
                <li>Siap diimpor: <strong class="text-emerald-700">${escMasterHtml(hasil.jumlah_siap)}</strong></li>
                <li>Dilewati (nama sudah ada/ganda): <strong>${escMasterHtml(hasil.jumlah_terlewat)}</strong></li>
                <li>Error: <strong class="text-rose-600">${escMasterHtml(hasil.jumlah_error)}</strong></li>
            </ul>
        `;
        if (Array.isArray(hasil.error) && hasil.error.length > 0) {
            html += `<div class="mt-2 rounded-xl bg-rose-50 px-3 py-2 text-rose-700">`;
            hasil.error.forEach(function (baris) {
                html += `<div>Baris ${escMasterHtml(baris.baris)} (${escMasterHtml(baris.nama)}): ${escMasterHtml(baris.pesan)}</div>`;
            });
            html += `</div>`;
        }
        if (Array.isArray(hasil.terlewat) && hasil.terlewat.length > 0) {
            html += `<div class="mt-2 rounded-xl bg-amber-50 px-3 py-2 text-amber-800">`;
            hasil.terlewat.forEach(function (baris) {
                html += `<div>Baris ${escMasterHtml(baris.baris)}: ${escMasterHtml(baris.nama)} &mdash; ${escMasterHtml(baris.alasan)}</div>`;
            });
            html += `</div>`;
        }
        html += `<p class="mt-2 text-[11.5px] text-slate-400">${escMasterHtml(hasil.pesan || "")}</p>`;
        kotak.innerHTML = html;
    } catch (error) {
        if (kotak) kotak.textContent = `Gagal membaca file: ${error.message}`;
    }
}

async function importObatExcel() {
    const berkas = ambilFileImportObat();
    if (!berkas) return;

    const centang = document.getElementById("centangTambahBaruImport");
    const tambahBaru = Boolean(centang && centang.checked);
    const tombol = document.getElementById("btnImportObat");
    if (tombol) {
        tombol.disabled = true;
        tombol.classList.add("opacity-60");
    }

    const formData = new FormData();
    formData.append("file", berkas);

    try {
        const response = await fetch(
            `${window.API_URL}/obat/import-excel?tambah_baru=${tambahBaru ? "true" : "false"}`,
            { method: "POST", body: formData },
        );
        const hasil = await response.json().catch(() => ({}));
        if (!response.ok) {
            let pesan =
                typeof hasil.detail === "string" ? hasil.detail : `HTTP ${response.status}`;
            if (hasil.detail && Array.isArray(hasil.detail.error)) {
                pesan =
                    (hasil.detail.message || "Ada baris tidak valid.") +
                    " " +
                    hasil.detail.error
                        .map(function (baris) {
                            return `Baris ${baris.baris}: ${baris.pesan}`;
                        })
                        .join("; ");
            }
            throw new Error(pesan);
        }
        tutupModalImportObat();
        tampilkanAlert(
            "Import Berhasil",
            `${hasil.jumlah_diimpor} obat baru ditambahkan. ${hasil.jumlah_terlewat} baris dilewati.`,
            "success",
        );
        await muatMasterObat();
    } catch (error) {
        tampilkanAlert("Import Gagal", error.message, "error");
    } finally {
        if (tombol) {
            tombol.disabled = false;
            tombol.classList.remove("opacity-60");
        }
    }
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
    if (timerCariMaster) clearTimeout(timerCariMaster);
    timerCariMaster = setTimeout(() => {
        timerCariMaster = null;
        muatMasterObat(1);
    }, 350);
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