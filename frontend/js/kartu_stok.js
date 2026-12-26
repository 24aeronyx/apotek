window.API_URL = window.API_URL || window.location.origin || "http://127.0.0.1:8000";

let masterObatKartuList = [];
let halamanObatKartu = 1;
let totalHalamanObatKartu = 1;
let totalObatKartu = 0;
const UKURAN_HALAMAN_OBAT_KARTU = 10;
const UKURAN_HALAMAN_KARTU_STOK = 10;
let ukuranObatKartu = UKURAN_HALAMAN_OBAT_KARTU;
let ukuranKartuStok = UKURAN_HALAMAN_KARTU_STOK;
let halamanKartuStok = 1;
let totalHalamanKartuStok = 1;
let totalKartuStok = 0;
let timerCariObatKartu = null;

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

async function isiOpsiKategoriKartu() {
    const select = document.getElementById("filterKategoriObatKartu");
    if (!select) return;

    const nilaiSebelumnya = select.value;
    let kategoriUnik = [];

    try {
        const res = await fetch(`${window.API_URL}/obat/kategori`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        kategoriUnik = Array.isArray(data) ? data.filter(Boolean) : [];
    } catch (e) {
        console.error("Gagal memuat daftar kategori obat:", e);
        kategoriUnik = [];
    }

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

function sinkronUkuranObatKartu() {
    const select = document.getElementById("ukuranObatKartu");
    if (select && select.value !== String(ukuranObatKartu)) {
        select.value = String(ukuranObatKartu);
    }
}

window.gantiUkuranObatKartu = function (nilai) {
    const ukuranBaru = Number(nilai) || 0;
    if (!ukuranBaru || ukuranBaru === ukuranObatKartu) return;
    ukuranObatKartu = ukuranBaru;
    window.muatMasterObatKartu(1);
};

function renderListObatKartu() {
    const container = document.getElementById("listObatKartu");
    const badgeTotal = document.getElementById("totalObatKartuBadge");
    const infoHal = document.getElementById("infoPaginationObatKartu");
    const btnPrev = document.getElementById("btnPrevObatKartu");
    const btnNext = document.getElementById("btnNextObatKartu");
    const selectedId = String(document.getElementById("selectedObatKartuId")?.value || "");

    if (!container) return;

    if (badgeTotal) {
        badgeTotal.textContent = `${totalObatKartu} item`;
    }

    if (halamanObatKartu > totalHalamanObatKartu) halamanObatKartu = totalHalamanObatKartu;
    if (halamanObatKartu < 1) halamanObatKartu = 1;

    if (infoHal) {
        infoHal.textContent = `Hal ${halamanObatKartu} / ${totalHalamanObatKartu}`;
    }
    if (btnPrev) btnPrev.disabled = halamanObatKartu <= 1;
    if (btnNext) btnNext.disabled = halamanObatKartu >= totalHalamanObatKartu;

    if (!Array.isArray(masterObatKartuList) || masterObatKartuList.length === 0) {
        container.innerHTML = `
            <div class="flex h-full flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-400">
                <i class="fa-solid fa-capsules mb-2 text-xl text-slate-300"></i>
                Tidak ada obat yang cocok dengan filter.
            </div>
        `;
        return;
    }

    container.innerHTML = masterObatKartuList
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

// Memuat daftar obat untuk panel kiri (server-side paging + filter)
window.muatMasterObatKartu = async function (halaman = 1) {
    const container = document.getElementById("listObatKartu");
    const keyword = (document.getElementById("inputCariObatKartu")?.value || "").trim();
    const kategori = (document.getElementById("filterKategoriObatKartu")?.value || "").trim();
    const statusStok = (document.getElementById("filterStatusStokKartu")?.value || "")
        .trim()
        .toLowerCase();

    const halamanTarget = Math.max(1, Number(halaman) || 1);
    const params = new URLSearchParams({
        halaman: String(halamanTarget),
        ukuran: String(ukuranObatKartu),
    });
    if (keyword) params.set("cari", keyword);
    if (kategori) params.set("kategori", kategori);
    if (statusStok === "kosong") params.set("stok", "habis");
    else if (statusStok === "menipis") params.set("stok", "menipis");

    try {
        const resObat = await fetch(`${window.API_URL}/obat?${params.toString()}`);
        if (!resObat.ok) throw new Error(`HTTP ${resObat.status}`);
        const data = await resObat.json();
        const envelope = window.ambilEnvelopeHalaman(data, ukuranObatKartu);

        if (envelope.items.length === 0 && halamanTarget > envelope.totalHalaman) {
            return window.muatMasterObatKartu(envelope.totalHalaman);
        }

        masterObatKartuList = envelope.items;
        halamanObatKartu = envelope.halaman;
        totalHalamanObatKartu = envelope.totalHalaman;
        totalObatKartu = envelope.total;
        ukuranObatKartu = envelope.ukuran;
        sinkronUkuranObatKartu();

        renderListObatKartu();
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
    if (timerCariObatKartu) clearTimeout(timerCariObatKartu);
    timerCariObatKartu = setTimeout(() => {
        timerCariObatKartu = null;
        window.muatMasterObatKartu(1);
    }, 300);
};

window.gantiHalamanObatKartu = function (delta) {
    const tujuan = halamanObatKartu + (Number(delta) || 0);
    if (tujuan < 1 || tujuan > totalHalamanObatKartu) return;
    window.muatMasterObatKartu(tujuan);
};

window.pilihObatKartu = function (id, nama) {
    const hiddenInput = document.getElementById("selectedObatKartuId");
    const labelAktif = document.getElementById("labelObatAktifKartu");

    if (hiddenInput) hiddenInput.value = id;
    if (labelAktif) labelAktif.textContent = nama || `Obat #${id}`;

    renderListObatKartu();
    window.muatDataKartuStok();
};

window.muatDataKartuStok = async function (halaman = 1) {
    const obatId = document.getElementById("selectedObatKartuId")?.value;
    const tanggal = document.getElementById("filterTanggal")?.value;
    const tbody = document.querySelector("#tabelKartuStok tbody");
    const elMasuk = document.getElementById("ringkasanMasukKartu");
    const elKeluar = document.getElementById("ringkasanKeluarKartu");
    const wadahHalaman = document.getElementById("paginationKartuStok");

    if (!tbody) return;

    if (elMasuk) elMasuk.textContent = "0";
    if (elKeluar) elKeluar.textContent = "0";

    if (!obatId) {
        halamanKartuStok = 1;
        totalHalamanKartuStok = 1;
        totalKartuStok = 0;
        if (wadahHalaman) wadahHalaman.innerHTML = "";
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

    const halamanTarget = Math.max(1, Number(halaman) || 1);
    const params = new URLSearchParams({
        halaman: String(halamanTarget),
        ukuran: String(ukuranKartuStok),
    });
    if (tanggal) params.set("tanggal", tanggal);

    try {
        const url = `${window.API_URL}/stok/kartu-stok/${encodeURIComponent(obatId)}?${params.toString()}`;
        const res = await fetch(url);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const payload = await res.json();
        const envelope = window.ambilEnvelopeHalaman(payload, ukuranKartuStok);

        if (envelope.items.length === 0 && halamanTarget > envelope.totalHalaman) {
            return window.muatDataKartuStok(envelope.totalHalaman);
        }

        halamanKartuStok = envelope.halaman;
        totalHalamanKartuStok = envelope.totalHalaman;
        totalKartuStok = envelope.total;
        ukuranKartuStok = envelope.ukuran;
        renderPaginationKartuStok();

        tbody.innerHTML = "";
        if (envelope.items.length === 0) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="7" class="px-6 py-12 text-center text-slate-400">
                        Tidak ada riwayat mutasi stok untuk filter ini.
                    </td>
                </tr>
            `;
            return;
        }

        tbody.innerHTML = envelope.items
            .map((row) => {
                const masuk = Number(row.masuk) || 0;
                const keluar = Number(row.keluar) || 0;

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

                return `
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
            })
            .join("");

        // Ringkasan total masuk/keluar seluruh periode filter (dari server), fallback ke total halaman
        const ringkasan = payload.ringkasan || null;
        const totalMasukHalaman = envelope.items.reduce((acc, row) => acc + (Number(row.masuk) || 0), 0);
        const totalKeluarHalaman = envelope.items.reduce((acc, row) => acc + (Number(row.keluar) || 0), 0);
        if (elMasuk) {
            elMasuk.textContent = String(ringkasan ? Number(ringkasan.masuk) || 0 : totalMasukHalaman);
        }
        if (elKeluar) {
            elKeluar.textContent = String(ringkasan ? Number(ringkasan.keluar) || 0 : totalKeluarHalaman);
        }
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

function renderPaginationKartuStok() {
    if (typeof window.renderKontrolHalaman !== "function") return;
    window.renderKontrolHalaman({
        wadah: "paginationKartuStok",
        halaman: halamanKartuStok,
        totalHalaman: totalHalamanKartuStok,
        total: totalKartuStok,
        ukuran: ukuranKartuStok,
        satuan: "mutasi",
        onGanti: function (halamanBaru) {
            window.muatDataKartuStok(halamanBaru);
        },
        onGantiUkuran: function (ukuranBaru) {
            ukuranKartuStok = ukuranBaru;
            window.muatDataKartuStok(1);
        },
    });
}

// Panggil fungsi inisialisasi saat script dimuat
isiOpsiKategoriKartu();
muatMasterObatKartu(1);

