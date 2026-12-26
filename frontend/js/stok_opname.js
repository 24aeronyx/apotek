window.API_URL = window.API_URL || window.location.origin || "http://127.0.0.1:8000";

let allBatchesOpname = [];
let searchOpnameBound = false;

function escOpnameHtml(nilai) {
    return String(nilai ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function getOpnameStorageKey() {
    const now = new Date();
    const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
    return `apotek_opname_checked_${ym}`;
}

function getCheckedBatchMap() {
    try {
        const raw = localStorage.getItem(getOpnameStorageKey());
        const parsed = raw ? JSON.parse(raw) : {};
        return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
        return {};
    }
}

function markBatchChecked(batchId, selisih) {
    const map = getCheckedBatchMap();
    map[String(batchId)] = {
        checkedAt: new Date().toISOString(),
        selisih: Number(selisih) || 0,
    };
    try {
        localStorage.setItem(getOpnameStorageKey(), JSON.stringify(map));
    } catch (e) {
        console.warn("Gagal menyimpan status opname:", e);
    }
}

function getEdInfo(tanggalEd) {
    if (!tanggalEd) {
        return { status: "none", selisihHari: null, label: "-" };
    }
    const hariIni = new Date();
    hariIni.setHours(0, 0, 0, 0);
    const tglExpired = new Date(tanggalEd);
    if (Number.isNaN(tglExpired.getTime())) {
        return { status: "none", selisihHari: null, label: tanggalEd };
    }
    tglExpired.setHours(0, 0, 0, 0);
    const selisihHari = Math.ceil((tglExpired - hariIni) / (1000 * 60 * 60 * 24));

    if (selisihHari < 0) return { status: "expired", selisihHari, label: tanggalEd };
    if (selisihHari <= 90) return { status: "near", selisihHari, label: tanggalEd };
    return { status: "ok", selisihHari, label: tanggalEd };
}

function bindSearchOpname() {
    if (searchOpnameBound) return;
    const input = document.getElementById("searchInput");
    if (!input) return;
    input.addEventListener("input", () => window.terapkanFilterOpname());
    searchOpnameBound = true;
}

function updateOpnameStats(batches) {
    const checkedMap = getCheckedBatchMap();
    const total = batches.length;
    let sudah = 0;
    let kritis = 0;

    batches.forEach((b) => {
        if (checkedMap[String(b.id)]) sudah += 1;
        const ed = getEdInfo(b.tanggal_kedaluwarsa);
        if (ed.status === "expired" || ed.status === "near") kritis += 1;
    });

    const belum = Math.max(0, total - sudah);
    const persen = total > 0 ? Math.round((sudah / total) * 100) : 0;

    const elTotal = document.getElementById("statOpnameTotal");
    const elSudah = document.getElementById("statOpnameSudah");
    const elBelum = document.getElementById("statOpnameBelum");
    const elKritis = document.getElementById("statOpnameKritis");
    const elPersen = document.getElementById("statOpnamePersen");

    if (elTotal) elTotal.textContent = String(total);
    if (elSudah) elSudah.textContent = String(sudah);
    if (elBelum) elBelum.textContent = String(belum);
    if (elKritis) elKritis.textContent = String(kritis);
    if (elPersen) elPersen.textContent = `${persen}% selesai`;
}

// 1. Fetch data langsung dari endpoint /obat
async function loadBatches() {
    const tbody = document.getElementById("batchTableBody");
    if (!tbody) return;

    bindSearchOpname();

    try {
        const response = await fetch(`${window.API_URL}/obat`);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const medicines = await response.json();

        const batches = [];
        (Array.isArray(medicines) ? medicines : []).forEach((m) => {
            if (Array.isArray(m.batches) && m.batches.length > 0) {
                m.batches.forEach((b) => {
                    batches.push({
                        id: b.id,
                        medicine_id: m.id,
                        nomor_batch: b.nomor_batch,
                        jumlah_stok: Number(b.jumlah_stok) || 0,
                        harga_beli: Number(b.harga_beli) || 0,
                        tanggal_kedaluwarsa: b.tanggal_kedaluwarsa,
                        stok_minimum: Number(m.stok_minimum ?? 5),
                        medicine: { nama: m.nama },
                    });
                });
            }
        });

        allBatchesOpname = batches;
        updateOpnameStats(allBatchesOpname);
        window.terapkanFilterOpname();
    } catch (error) {
        console.error("Gagal mengambil data batch obat:", error);
        tbody.innerHTML = `
            <tr>
                <td colspan="7" class="px-4 py-8 text-center font-medium text-rose-600">
                    Gagal mengambil data batch obat.
                </td>
            </tr>
        `;
    }
}

window.terapkanFilterOpname = function () {
    const keyword = (document.getElementById("searchInput")?.value || "")
        .trim()
        .toLowerCase();
    const statusOpname = document.getElementById("filterStatusOpname")?.value || "semua";
    const statusEd = document.getElementById("filterStatusEd")?.value || "semua";
    const checkedMap = getCheckedBatchMap();

    const filtered = allBatchesOpname.filter((b) => {
        const namaObat = (b.medicine?.nama || "").toLowerCase();
        const noBatch = (b.nomor_batch || "").toLowerCase();
        const matchKeyword = !keyword || namaObat.includes(keyword) || noBatch.includes(keyword);

        const isChecked = Boolean(checkedMap[String(b.id)]);
        const matchOpname =
            statusOpname === "semua" ||
            (statusOpname === "sudah" && isChecked) ||
            (statusOpname === "belum" && !isChecked);

        const edInfo = getEdInfo(b.tanggal_kedaluwarsa);
        const matchEd =
            statusEd === "semua" ||
            (statusEd === "expired" && edInfo.status === "expired") ||
            (statusEd === "near" && edInfo.status === "near");

        return matchKeyword && matchOpname && matchEd;
    });

    renderTable(filtered);
};

// 2. Tampilkan Data ke Tabel dengan Indikator Peringatan & Status Opname
function renderTable(batches) {
    const tbody = document.getElementById("batchTableBody");
    if (!tbody) return;

    if (!Array.isArray(batches) || batches.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="7" class="px-4 py-8 text-center text-slate-400">
                    Tidak ada batch obat yang cocok dengan filter.
                </td>
            </tr>
        `;
        return;
    }

    const checkedMap = getCheckedBatchMap();

    tbody.innerHTML = batches
        .map((b) => {
            const ed = getEdInfo(b.tanggal_kedaluwarsa);
            const checkedMeta = checkedMap[String(b.id)];
            const isChecked = Boolean(checkedMeta);

            const badges = [];
            if (ed.status === "expired") {
                badges.push(
                    `<span class="rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-700 ring-1 ring-inset ring-rose-200/80">EXPIRED</span>`
                );
            } else if (ed.status === "near") {
                badges.push(
                    `<span class="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-700 ring-1 ring-inset ring-amber-200/80">ED &le; 90h</span>`
                );
            }

            if (b.jumlah_stok <= b.stok_minimum) {
                badges.push(
                    `<span class="rounded-full bg-orange-50 px-2 py-0.5 text-[10px] font-bold text-orange-700 ring-1 ring-inset ring-orange-200/80">Stok Menipis</span>`
                );
            }

            const rowClass =
                ed.status === "expired"
                    ? "bg-rose-50/45 hover:bg-rose-50/80"
                    : ed.status === "near"
                      ? "bg-amber-50/45 hover:bg-amber-50/80"
                      : "hover:bg-slate-50/80";

            let statusCell = `
                <span class="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-600">
                    <span class="h-1.5 w-1.5 rounded-full bg-amber-500"></span>
                    Belum
                </span>
            `;
            if (isChecked) {
                const diff = Number(checkedMeta.selisih) || 0;
                const diffText = diff > 0 ? ` (+${diff})` : diff < 0 ? ` (${diff})` : " (0)";
                statusCell = `
                    <span class="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-200/80">
                        <i class="fa-solid fa-check text-[10px]"></i>
                        Sudah${escOpnameHtml(diffText)}
                    </span>
                `;
            }

            const namaObat = b.medicine?.nama || `Obat ID: ${b.medicine_id}`;
            const labelModal = `${namaObat} (Batch ${b.nomor_batch || "-"})`;

            return `
                <tr class="transition ${rowClass}">
                    <td class="whitespace-nowrap px-4 py-3">
                        <span class="rounded-lg bg-slate-100 px-2.5 py-1 font-mono text-xs font-semibold text-slate-700">
                            ${escOpnameHtml(b.nomor_batch || "-")}
                        </span>
                    </td>
                    <td class="px-4 py-3">
                        <div class="font-semibold text-slate-900">${escOpnameHtml(namaObat)}</div>
                        ${badges.length ? `<div class="mt-1 flex flex-wrap gap-1">${badges.join("")}</div>` : ""}
                    </td>
                    <td class="whitespace-nowrap px-4 py-3 text-right text-slate-700">
                        Rp ${b.harga_beli.toLocaleString("id-ID")}
                    </td>
                    <td class="whitespace-nowrap px-4 py-3 text-slate-600">
                        ${escOpnameHtml(ed.label)}
                    </td>
                    <td class="whitespace-nowrap px-4 py-3 text-center">
                        <span class="inline-flex rounded-lg bg-emerald-50 px-2.5 py-1 font-bold text-emerald-800">
                            ${b.jumlah_stok}
                        </span>
                    </td>
                    <td class="whitespace-nowrap px-4 py-3 text-center">${statusCell}</td>
                    <td class="whitespace-nowrap px-4 py-3 text-center">
                        <button
                            type="button"
                            onclick="openOpnameModal(${Number(b.id)}, '${escOpnameHtml(labelModal)}', ${b.jumlah_stok})"
                            class="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-700"
                        >
                            <i class="fa-solid fa-pen-to-square"></i> Opname
                        </button>
                    </td>
                </tr>
            `;
        })
        .join("");
}

// 3. Buka Modal Form Opname
function openOpnameModal(batchId, namaObat, stokLama) {
    document.getElementById("opnameBatchId").value = batchId;
    document.getElementById("opnameNamaObat").value = namaObat;
    document.getElementById("opnameStokLama").value = stokLama;
    document.getElementById("opnameStokBaru").value = stokLama;
    document.getElementById("opnameCatatan").value = "";

    if (typeof window.updatePreviewSelisihOpname === "function") {
        window.updatePreviewSelisihOpname();
    }

    const modal = document.getElementById("modalOpname");
    if (modal) {
        modal.classList.remove("hidden");
        modal.classList.add("flex");
    }
}

// Tutup Modal
function tutupOpnameModal() {
    const modal = document.getElementById("modalOpname");
    if (!modal) return;
    modal.classList.add("hidden");
    modal.classList.remove("flex");
}

async function handleOpnameSubmit(e) {
    e.preventDefault();

    const batchId = parseInt(document.getElementById("opnameBatchId").value, 10);
    const stokBaru = parseInt(document.getElementById("opnameStokBaru").value, 10);
    const alasan = document.getElementById("opnameKeterangan").value;
    const catatan = (document.getElementById("opnameCatatan").value || "").trim();

    const keteranganLengkap = catatan ? `${alasan} - Note: ${catatan}` : alasan;

    const payload = {
        batch_id: batchId,
        stok_fisik_baru: stokBaru,
        keterangan: keteranganLengkap,
    };

    try {
        const response = await fetch(`${window.API_URL}/stok/opname`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
        });

        const result = await response.json().catch(() => ({}));

        if (response.ok) {
            const selisih = Number(result.selisih ?? 0);
            markBatchChecked(batchId, selisih);
            tutupOpnameModal();

            const warnaSelisih = selisih >= 0 ? "text-emerald-700" : "text-rose-600";
            const teksSelisih = selisih > 0 ? `+${selisih}` : String(selisih);

            tampilkanAlertCustom(
                "Berhasil!",
                `Stok opname berhasil disimpan.<br>Selisih perubahan: <strong class="${warnaSelisih}">${teksSelisih} Unit</strong>`,
                "success"
            );
            await loadBatches();
        } else {
            const errMsg =
                typeof result.detail === "string"
                    ? result.detail
                    : "Terjadi kesalahan pada sistem.";
            tampilkanAlertCustom("Gagal", errMsg, "error");
        }
    } catch (error) {
        console.error("Error opname:", error);
        tampilkanAlertCustom(
            "Kesalahan Koneksi",
            "Gagal terhubung ke server backend!",
            "error"
        );
    }
}

function tutupAlertOpnameCustom() {
    const alertModal = document.getElementById("modalAlertCustom");
    if (!alertModal) return;
    alertModal.classList.add("hidden");
    alertModal.classList.remove("flex");
}

// Fungsi pendukung untuk memunculkan modal alert kustom
function tampilkanAlertCustom(judul, pesan, tipe = "success") {
    let alertModal = document.getElementById("modalAlertCustom");
    if (!alertModal) {
        const div = document.createElement("div");
        div.id = "modalAlertCustom";
        div.className =
            "fixed inset-0 z-[2000] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs";
        div.innerHTML = `
            <div class="w-full max-w-[400px] rounded-3xl border border-slate-200/80 bg-white p-6 text-center shadow-pop">
                <div id="alertCustomIcon" class="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl text-2xl"></div>
                <h3 id="alertCustomTitle" class="text-base font-bold text-slate-900"></h3>
                <p id="alertCustomMessage" class="mt-1.5 mb-5 text-sm text-slate-500"></p>
                <button type="button" onclick="tutupAlertOpnameCustom()" class="w-full cursor-pointer rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-700">OK</button>
            </div>
        `;
        document.body.appendChild(div);
        alertModal = div;
    }

    const iconEl = document.getElementById("alertCustomIcon");
    const titleEl = document.getElementById("alertCustomTitle");
    const msgEl = document.getElementById("alertCustomMessage");

    if (titleEl) titleEl.innerText = judul;
    if (msgEl) msgEl.innerHTML = pesan;

    if (iconEl) {
        if (tipe === "success") {
            iconEl.className =
                "mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-2xl text-emerald-600";
            iconEl.innerHTML = '<i class="fa-solid fa-circle-check"></i>';
        } else {
            iconEl.className =
                "mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-50 text-2xl text-rose-600";
            iconEl.innerHTML = '<i class="fa-solid fa-triangle-exclamation"></i>';
        }
    }

    alertModal.classList.remove("hidden");
    alertModal.classList.add("flex");
}