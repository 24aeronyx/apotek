window.API_URL = window.API_URL || window.location.origin || "http://127.0.0.1:8000";

let masterObatKartuList = [];
let filteredObatKartuList = [];
let halamanObatKartu = 1;
const UKURAN_HALAMAN_OBAT_KARTU = 12;

function escKartuHtml(nilai) {
    return String(nilai ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function ambilTotalStokObat(obat) {
    const raw =
        obat?.total_stok ??
        obat?.stok_total ??
        obat?.jumlah_stok ??
        obat?.stok ??
        0;
    const num = Number(raw);
    return Number.isFinite(num) ? num : 0;
}

function ambilStokMinimumObat(obat) {
    const raw = obat?.stok_minimum ?? obat?.min_stok ?? 0;
    const num = Number(raw);
    return Number.isFinite(num) ? num : 0;
}

function isiOpsiKategoriKartu(daftarObat) {
    const select = document.getElementById("filterKategoriObatKartu");
    if (!select) return;

    const nilaiSebelumnya = select.value;
    const kategoriUnik = [
        ...new Set(
            daftarObat
                .map((m) => (m.kategori || "").trim())
                .filter(Boolean)
        ),
    ].sort((a, b) => a.localeCompare(b, "id"));

    select.innerHTML = `<option value="">Semua Kategori</option>`;
    kategoriUnik.forEach((kat) => {
        const opt = document.createElement("option");
        opt.value = kat;
        opt.textContent = kat;
        select.appendChild(opt);
    });

    if (kategoriUnik.includes(nilaiSebelumnya)) {
        select.value = nilaiSebelumnya;
    }
}

function renderListObatKartu() {
    const container = document.getElementById("listObatKartu");
    const badgeTotal = document.getElementById("totalObatKartuBadge");
    const infoHal = document.getElementById("infoPaginationObatKartu");
    const btnPrev = document.getElementById("btnPrevObatKartu");
    const btnNext = document.getElementById("btnNextObatKartu");
    const selectedId = String(document.getElementById("selectedObatKartuId")?.value || "");

    if (!container) return;

    if (badgeTotal) {
        badgeTotal.textContent = `${filteredObatKartuList.length} item`;
    }

    const totalHalaman = Math.max(
        1,
        Math.ceil(filteredObatKartuList.length / UKURAN_HALAMAN_OBAT_KARTU)
    );
    if (halamanObatKartu > totalHalaman) halamanObatKartu = totalHalaman;
    if (halamanObatKartu < 1) halamanObatKartu = 1;

    if (infoHal) {
        infoHal.textContent = `Hal ${halamanObatKartu} / ${totalHalaman}`;
    }
    if (btnPrev) btnPrev.disabled = halamanObatKartu <= 1;
    if (btnNext) btnNext.disabled = halamanObatKartu >= totalHalaman;

    if (filteredObatKartuList.length === 0) {
        container.innerHTML = `
            <div class="flex h-full flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-400">
                <i class="fa-solid fa-capsules mb-2 text-xl text-slate-300"></i>
                Tidak ada obat yang cocok dengan filter.
            </div>
        `;
        return;
    }

    const start = (halamanObatKartu - 1) * UKURAN_HALAMAN_OBAT_KARTU;
    const slice = filteredObatKartuList.slice(start, start + UKURAN_HALAMAN_OBAT_KARTU);

    container.innerHTML = slice
        .map((m) => {
            const isActive = selectedId === String(m.id);
            const stok = ambilTotalStokObat(m);
            const minStok = ambilStokMinimumObat(m);

            let stokBadge = `<span class="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">Stok: ${stok}</span>`;
            if (stok <= 0) {
                stokBadge = `<span class="rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-semibold text-rose-700 ring-1 ring-inset ring-rose-200/70">Habis</span>`;
            } else if (minStok > 0 && stok <= minStok) {
                stokBadge = `<span class="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700 ring-1 ring-inset ring-amber-200/70">Stok: ${stok}</span>`;
            }

            const activeClasses = isActive
                ? "border-emerald-500 bg-emerald-50/90 ring-1 ring-emerald-500/30"
                : "border-slate-200/70 bg-white hover:border-emerald-300 hover:bg-emerald-50/40";

            return `
                <button
                    type="button"
                    data-obat-id="${escKartuHtml(m.id)}"
                    onclick="pilihObatKartu(${Number(m.id)}, '${escKartuHtml(m.nama)}')"
                    class="flex w-full cursor-pointer items-center justify-between gap-3 rounded-2xl border p-3 text-left transition ${activeClasses}"
                >
                    <div class="min-w-0 flex-1">
                        <p class="truncate text-sm font-semibold text-slate-900">${escKartuHtml(m.nama)}</p>
                        <p class="mt-0.5 truncate text-[11px] text-slate-500">${escKartuHtml(m.kategori || "Umum")}</p>
                    </div>
                    <div class="shrink-0">${stokBadge}</div>
                </button>
            `;
        })
        .join("");
}

// Memuat data master obat saat halaman dibuka
window.muatMasterObatKartu = async function () {
    const container = document.getElementById("listObatKartu");
    try {
        const resObat = await fetch(`${window.API_URL}/obat`);
        if (!resObat.ok) throw new Error(`HTTP ${resObat.status}`);
        const data = await resObat.json();
        masterObatKartuList = Array.isArray(data) ? data : [];

        isiOpsiKategoriKartu(masterObatKartuList);
        halamanObatKartu = 1;
        window.filterDropdownObatKartu();
    } catch (e) {
        console.error("Gagal memuat master obat untuk kartu stok:", e);
        if (container) {
            container.innerHTML = `
                <div class="flex h-full flex-col items-center justify-center rounded-2xl border border-rose-200 bg-rose-50/70 p-6 text-center text-xs text-rose-600">
                    Gagal memuat daftar obat.
                </div>
            `;
        }
    }
};

window.filterDropdownObatKartu = function () {
    const keyword = (document.getElementById("inputCariObatKartu")?.value || "")
        .trim()
        .toLowerCase();
    const kategori = (document.getElementById("filterKategoriObatKartu")?.value || "")
        .trim()
        .toLowerCase();
    const statusStok = (document.getElementById("filterStatusStokKartu")?.value || "")
        .trim()
        .toLowerCase();

    filteredObatKartuList = masterObatKartuList.filter((m) => {
        const nama = (m.nama || "").toLowerCase();
        const kat = (m.kategori || "").toLowerCase();
        const cocokKeyword = !keyword || nama.includes(keyword) || kat.includes(keyword);
        const cocokKategori = !kategori || kat === kategori;

        const stok = ambilTotalStokObat(m);
        const minStok = ambilStokMinimumObat(m);
        let cocokStatus = true;
        if (statusStok === "kosong") {
            cocokStatus = stok <= 0;
        } else if (statusStok === "menipis") {
            cocokStatus = stok > 0 && minStok > 0 && stok <= minStok;
        }

        return cocokKeyword && cocokKategori && cocokStatus;
    });

    halamanObatKartu = 1;
    renderListObatKartu();
};

window.gantiHalamanObatKartu = function (delta) {
    halamanObatKartu += Number(delta) || 0;
    renderListObatKartu();
};

window.pilihObatKartu = function (id, nama) {
    const hiddenInput = document.getElementById("selectedObatKartuId");
    const labelAktif = document.getElementById("labelObatAktifKartu");

    if (hiddenInput) hiddenInput.value = id;
    if (labelAktif) labelAktif.textContent = nama || `Obat #${id}`;

    renderListObatKartu();
    window.muatDataKartuStok();
};

window.muatDataKartuStok = async function () {
    const obatId = document.getElementById("selectedObatKartuId")?.value;
    const tanggal = document.getElementById("filterTanggal")?.value;
    const tbody = document.querySelector("#tabelKartuStok tbody");
    const elMasuk = document.getElementById("ringkasanMasukKartu");
    const elKeluar = document.getElementById("ringkasanKeluarKartu");

    if (!tbody) return;

    if (elMasuk) elMasuk.textContent = "0";
    if (elKeluar) elKeluar.textContent = "0";

    if (!obatId) {
        tbody.innerHTML = `
            <tr>
                <td colspan="7" class="px-6 py-16 text-center text-slate-400">
                    <i class="fa-solid fa-arrow-left mb-2 block text-lg text-slate-300"></i>
                    Pilih salah satu obat di panel kiri untuk melihat kartu stok.
                </td>
            </tr>
        `;
        return;
    }

    tbody.innerHTML = `
        <tr>
            <td colspan="7" class="px-6 py-12 text-center text-slate-400">
                Memuat riwayat mutasi...
            </td>
        </tr>
    `;

    try {
        let url = `${window.API_URL}/stok/kartu-stok/${encodeURIComponent(obatId)}`;
        if (tanggal) {
            url += `?tanggal=${encodeURIComponent(tanggal)}`;
        }

        const res = await fetch(url);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();

        tbody.innerHTML = "";
        if (!Array.isArray(data) || data.length === 0) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="7" class="px-6 py-12 text-center text-slate-400">
                        Tidak ada riwayat mutasi stok untuk filter ini.
                    </td>
                </tr>
            `;
            return;
        }

        let totalMasuk = 0;
        let totalKeluar = 0;

        data.forEach((row) => {
            const masuk = Number(row.masuk) || 0;
            const keluar = Number(row.keluar) || 0;
            totalMasuk += masuk;
            totalKeluar += keluar;

            let badgeClass = "bg-sky-50 text-sky-700 ring-sky-200/80";
            const jenis = (row.jenis_transaksi || "").toUpperCase();

            if (jenis.includes("PEMBELIAN")) {
                badgeClass = "bg-emerald-50 text-emerald-700 ring-emerald-200/80";
            } else if (jenis.includes("PENJUALAN")) {
                badgeClass = "bg-amber-50 text-amber-700 ring-amber-200/80";
            } else if (jenis.includes("OPNAME")) {
                badgeClass = "bg-violet-50 text-violet-700 ring-violet-200/80";
            } else if (jenis.includes("RETUR")) {
                badgeClass = "bg-rose-50 text-rose-700 ring-rose-200/80";
            }

            const masukFormatted = masuk > 0 ? `+${masuk}` : "-";
            const keluarFormatted = keluar > 0 ? `-${keluar}` : "-";

            tbody.innerHTML += `
                <tr class="transition hover:bg-slate-50/80">
                    <td class="whitespace-nowrap px-4 py-3 text-slate-600">${escKartuHtml(row.tanggal)}</td>
                    <td class="px-4 py-3 font-semibold text-slate-900">${escKartuHtml(row.nama_obat)}</td>
                    <td class="whitespace-nowrap px-4 py-3">
                        <span class="inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${badgeClass}">
                            ${escKartuHtml(row.jenis_transaksi)}
                        </span>
                    </td>
                    <td class="whitespace-nowrap px-4 py-3 text-center font-bold text-emerald-600">${masukFormatted}</td>
                    <td class="whitespace-nowrap px-4 py-3 text-center font-bold text-rose-600">${keluarFormatted}</td>
                    <td class="whitespace-nowrap bg-emerald-50/60 px-4 py-3 text-center font-bold text-emerald-800">${escKartuHtml(row.stok_sisa)}</td>
                    <td class="px-4 py-3 text-slate-500">${escKartuHtml(row.keterangan || "-")}</td>
                </tr>
            `;
        });

        if (elMasuk) elMasuk.textContent = String(totalMasuk);
        if (elKeluar) elKeluar.textContent = String(totalKeluar);
    } catch (e) {
        console.error(e);
        tbody.innerHTML = `
            <tr>
                <td colspan="7" class="px-6 py-12 text-center font-medium text-rose-600">
                    Gagal memuat data kartu stok.
                </td>
            </tr>
        `;
    }
};

// Panggil fungsi inisialisasi master obat saat script dimuat
muatMasterObatKartu();