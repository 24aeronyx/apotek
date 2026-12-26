window.API_URL = window.API_URL || window.location.origin || "http://127.0.0.1:8000";
let listFakturGlobal = [];

function escFakturHtml(nilai) {
    return String(nilai ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function setModalDetailFakturVisibility(show) {
    const modal = document.getElementById("modalDetailFaktur");
    if (!modal) return;
    if (show) {
        modal.classList.remove("hidden");
        modal.classList.add("flex");
    } else {
        modal.classList.add("hidden");
        modal.classList.remove("flex");
    }
}

async function muatDaftarFaktur() {
    const tbody = document.querySelector("#tabelDaftarFaktur tbody");
    if (!tbody) return;

    try {
        const res = await fetch(`${window.API_URL}/pembelian`); // Endpoint backend list pembelian
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        listFakturGlobal = Array.isArray(data) ? data : [];
        renderTabelFaktur(listFakturGlobal);
    } catch (e) {
        console.error("Gagal memuat daftar faktur:", e);
        tbody.innerHTML = `
            <tr>
                <td colspan="6" class="px-4 py-8 text-center font-medium text-rose-600">
                    Gagal terhubung ke server.
                </td>
            </tr>
        `;
    }
}

function renderTabelFaktur(data) {
    const tbody = document.querySelector("#tabelDaftarFaktur tbody");
    if (!tbody) return;

    if (!Array.isArray(data) || data.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="6" class="px-4 py-8 text-center text-slate-400">
                    Belum ada faktur pembelian tercatat.
                </td>
            </tr>
        `;
        return;
    }

    tbody.innerHTML = data
        .map((faktur) => {
            const noFaktur = escFakturHtml(faktur.nomor_faktur);
            const supplier = escFakturHtml(
                faktur.nama_supplier || `Supplier #${faktur.supplier_id}`
            );
            const tglFaktur = escFakturHtml(faktur.tanggal_faktur || "-");
            const jatuhTempo = escFakturHtml(faktur.tanggal_jatuh_tempo || "-");
            const totalBayar = Number(faktur.total_pembayaran || 0).toLocaleString(
                "id-ID"
            );

            return `
                <tr class="transition hover:bg-slate-50/80">
                    <td class="whitespace-nowrap px-4 py-3 font-mono font-semibold text-slate-900">${noFaktur}</td>
                    <td class="px-4 py-3 text-slate-700">${supplier}</td>
                    <td class="whitespace-nowrap px-4 py-3 text-slate-600">${tglFaktur}</td>
                    <td class="whitespace-nowrap px-4 py-3 font-semibold text-rose-600">${jatuhTempo}</td>
                    <td class="whitespace-nowrap px-4 py-3 text-right font-bold text-emerald-700">Rp ${totalBayar}</td>
                    <td class="whitespace-nowrap px-4 py-3 text-center">
                        <button
                            type="button"
                            onclick="detailFaktur(${Number(faktur.id)})"
                            class="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs font-semibold text-sky-700 transition hover:bg-sky-600 hover:text-white"
                        >
                            <i class="fa-solid fa-eye"></i> Detail
                        </button>
                    </td>
                </tr>
            `;
        })
        .join("");
}

function filterDaftarFaktur() {
    const keyword = (document.getElementById("cariFaktur")?.value || "")
        .trim()
        .toLowerCase();
    const filtered = listFakturGlobal.filter((f) => {
        const noFaktur = (f.nomor_faktur || "").toLowerCase();
        const supplier = (f.nama_supplier || "").toLowerCase();
        return noFaktur.includes(keyword) || supplier.includes(keyword);
    });
    renderTabelFaktur(filtered);
}

// Fungsi membuka modal detail rincian item faktur gaya nota profesional
window.detailFaktur = async function (id) {
    try {
        const res = await fetch(`${window.API_URL}/pembelian/${id}`);
        const data = await res.json().catch(() => ({}));

        if (!res.ok) {
            alert("Gagal memuat rincian faktur.");
            return;
        }

        // Isi data ke elemen modal nota
        document.getElementById("modalNoFakturText").innerText =
            data.nomor_faktur || "-";
        document.getElementById("modalNamaSupplier").innerText =
            `Supplier: ${data.nama_supplier || "-"}`;
        document.getElementById("modalTglFakturText").innerText =
            data.tanggal_faktur || "-";
        document.getElementById("modalTglJatuhTempoText").innerText =
            data.tanggal_jatuh_tempo || "-";
        document.getElementById("modalTglInputText").innerText =
            data.tanggal_pembelian || "-";

        const tbody = document.querySelector("#tabelItemFakturDetail tbody");
        let subtotalKeseluruhan = 0;

        if (!Array.isArray(data.items) || data.items.length === 0) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="7" class="px-4 py-6 text-center text-slate-400">
                        Tidak ada item dalam faktur ini.
                    </td>
                </tr>
            `;
        } else {
            tbody.innerHTML = data.items
                .map((item, index) => {
                    const jumlah = Number(item.jumlah || 0);
                    const hargaSatuan = Number(item.harga_beli_satuan || 0);
                    const subtotal =
                        item.subtotal !== undefined && item.subtotal !== null
                            ? Number(item.subtotal)
                            : jumlah * hargaSatuan;
                    subtotalKeseluruhan += subtotal;

                    return `
                        <tr class="transition hover:bg-slate-50/70">
                            <td class="px-3.5 py-2.5 text-center text-slate-500">${index + 1}</td>
                            <td class="px-3.5 py-2.5 font-semibold text-slate-900">${escFakturHtml(item.nama_obat)}</td>
                            <td class="whitespace-nowrap px-3.5 py-2.5 font-mono text-xs text-slate-600">${escFakturHtml(item.nomor_batch || "-")}</td>
                            <td class="whitespace-nowrap px-3.5 py-2.5 text-center text-slate-600">${escFakturHtml(item.tanggal_kedaluwarsa || "-")}</td>
                            <td class="whitespace-nowrap px-3.5 py-2.5 text-center font-semibold text-slate-800">${jumlah}</td>
                            <td class="whitespace-nowrap px-3.5 py-2.5 text-right text-slate-600">Rp ${hargaSatuan.toLocaleString("id-ID")}</td>
                            <td class="whitespace-nowrap px-3.5 py-2.5 text-right font-bold text-slate-900">Rp ${subtotal.toLocaleString("id-ID")}</td>
                        </tr>
                    `;
                })
                .join("");
        }

        const diskonFaktur = Number(data.diskon_nominal || 0);
        const setelahDiskon = Math.max(0, subtotalKeseluruhan - diskonFaktur);

        // Logika PPN: Jika termasuk_ppn True, PPN = 0 (karena sudah di dalam harga).
        // Jika False, PPN = 11% dari setelahDiskon.
        const nilaiPpn = data.termasuk_ppn ? 0 : setelahDiskon * 0.11;
        const grandTotal =
            data.total_pembayaran !== undefined && data.total_pembayaran !== null
                ? Number(data.total_pembayaran)
                : setelahDiskon + nilaiPpn;

        document.getElementById("summaryTotalHarga").innerText =
            `Rp ${subtotalKeseluruhan.toLocaleString("id-ID")}`;
        document.getElementById("summaryDiskon").innerText =
            `Rp ${diskonFaktur.toLocaleString("id-ID")}`;
        document.getElementById("summaryPpn").innerText =
            `Rp ${Math.round(nilaiPpn).toLocaleString("id-ID")}`;
        document.getElementById("summaryNilaiAkhir").innerText =
            `Rp ${Math.round(grandTotal).toLocaleString("id-ID")}`;

        setModalDetailFakturVisibility(true);
    } catch (e) {
        console.error(e);
        alert("Terjadi kesalahan saat mengambil data detail.");
    }
};

window.tutupModalDetailFaktur = function () {
    setModalDetailFakturVisibility(false);
};

muatDaftarFaktur();