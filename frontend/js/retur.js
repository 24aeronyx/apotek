window.API_URL = window.API_URL || window.location.origin || "http://127.0.0.1:8000";
let keranjangRetur = [];
let masterObatListRetur = [];

function escReturHtml(nilai) {
    return String(nilai ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

window.muatMasterObatRetur = async function () {
    try {
        const resObat = await fetch(`${window.API_URL}/obat`);
        if (!resObat.ok) throw new Error(`HTTP ${resObat.status}`);
        const data = await resObat.json();
        masterObatListRetur = Array.isArray(data) ? data : [];
    } catch (e) {
        console.error("Gagal memuat master obat untuk retur:", e);
    }
};

// Fungsi filter pencarian obat secara instan
window.filterDropdownObatRetur = function () {
    const keyword = (document.getElementById("inputCariObatRetur")?.value || "")
        .trim()
        .toLowerCase();
    const dropdown = document.getElementById("dropdownHasilObatRetur");
    if (!dropdown) return;

    if (!keyword) {
        dropdown.classList.add("hidden");
        dropdown.innerHTML = "";
        return;
    }

    const filtered = masterObatListRetur.filter((m) => {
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
                onclick="pilihObatRetur(${Number(m.id)}, '${escReturHtml(m.nama)}')"
                class="flex w-full cursor-pointer items-center justify-between gap-2 border-b border-slate-100 px-3.5 py-2.5 text-left text-sm transition last:border-b-0 hover:bg-emerald-50/70"
            >
                <span class="font-semibold text-slate-900">${escReturHtml(m.nama)}</span>
                <span class="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500">${escReturHtml(m.kategori || "Umum")}</span>
            </button>
        `
        )
        .join("");
    dropdown.classList.remove("hidden");
};

// Saat obat diklik dari hasil pencarian
window.pilihObatRetur = async function (id, nama) {
    const hiddenEl = document.getElementById("selectedMedicineIdRetur");
    const inputEl = document.getElementById("inputCariObatRetur");
    const dropdown = document.getElementById("dropdownHasilObatRetur");

    if (hiddenEl) hiddenEl.value = id;
    if (inputEl) inputEl.value = nama;
    if (dropdown) dropdown.classList.add("hidden");

    // Otomatis tarik data batch aktif untuk obat tersebut
    await muatBatchObatTerpilih(id);
};

// Mengambil list batch aktif berdasarkan ID obat
async function muatBatchObatTerpilih(obatId) {
    const selectBatch = document.getElementById("selectBatchRetur");
    if (!selectBatch) return;

    try {
        const res = await fetch(`${window.API_URL}/obat/${obatId}/batches`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const batches = await res.json();

        if (!Array.isArray(batches) || batches.length === 0) {
            selectBatch.innerHTML = `<option value="">Tidak ada batch aktif</option>`;
        } else {
            selectBatch.innerHTML = batches
                .map(
                    (b) =>
                        `<option value="${escReturHtml(b.nomor_batch)}">Batch: #${escReturHtml(b.nomor_batch)} (Sisa: ${Number(b.jumlah_stok || 0)}, ED: ${escReturHtml(b.tanggal_kedaluwarsa || "-")})</option>`
                )
                .join("");
        }
    } catch (e) {
        console.error("Gagal memuat batch:", e);
        selectBatch.innerHTML = `<option value="">Gagal memuat batch</option>`;
    }
}

window.toggleBatchDropdown = function () {
    const kondisi = document.getElementById("kondisiObat")?.value;
    const containerBatch = document.getElementById("containerBatchRetur");
    if (!containerBatch) return;

    if (kondisi === "rusak") {
        containerBatch.classList.add("hidden");
    } else {
        containerBatch.classList.remove("hidden");
    }
};

window.tambahItemKeranjangRetur = function () {
    const obatIdVal = document.getElementById("selectedMedicineIdRetur")?.value || "";
    const obatId = parseInt(obatIdVal, 10);
    const obatObj = masterObatListRetur.find((m) => Number(m.id) === obatId);
    const jumlah = parseInt(document.getElementById("jumlahRetur")?.value || "0", 10);
    const kondisi = document.getElementById("kondisiObat")?.value || "layak";
    const selectBatchEl = document.getElementById("selectBatchRetur");
    const nomorBatch =
        kondisi === "layak" && selectBatchEl ? selectBatchEl.value : null;

    if (!obatObj || !obatIdVal || jumlah <= 0) {
        alert(
            "Silakan ketik dan pilih obat dari hasil pencarian, serta masukkan jumlah retur dengan benar!"
        );
        return;
    }

    if (kondisi === "layak" && !nomorBatch) {
        alert("Pilih nomor batch asal yang valid untuk mengembalikan stok!");
        return;
    }

    keranjangRetur.push({
        medicine_id: obatId,
        nama_obat: obatObj.nama,
        jumlah,
        kondisi,
        nomor_batch: nomorBatch,
    });

    renderDrafRetur();

    // Reset input form kecil setelah ditambah
    document.getElementById("selectedMedicineIdRetur").value = "";
    document.getElementById("inputCariObatRetur").value = "";
    document.getElementById("jumlahRetur").value = "1";
    if (selectBatchEl) selectBatchEl.innerHTML = "";
};

function renderDrafRetur() {
    const tbody = document.querySelector("#tabelDrafRetur tbody");
    if (!tbody) return;

    if (keranjangRetur.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="5" class="px-4 py-8 text-center text-slate-400">
                    Belum ada item retur ditambahkan.
                </td>
            </tr>
        `;
        return;
    }

    tbody.innerHTML = keranjangRetur
        .map((item, index) => {
            const badgeKondisi =
                item.kondisi === "layak"
                    ? '<span class="inline-flex rounded-full bg-sky-50 px-2.5 py-1 text-xs font-semibold text-sky-700 ring-1 ring-inset ring-sky-200/80">Layak Jual (Masuk Stok)</span>'
                    : '<span class="inline-flex rounded-full bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700 ring-1 ring-inset ring-rose-200/80">Rusak / Buang</span>';

            return `
                <tr class="transition hover:bg-slate-50/80">
                    <td class="px-4 py-3 font-semibold text-slate-900">${escReturHtml(item.nama_obat)}</td>
                    <td class="whitespace-nowrap px-4 py-3 text-center font-semibold text-slate-800">${Number(item.jumlah)} Unit</td>
                    <td class="whitespace-nowrap px-4 py-3">${badgeKondisi}</td>
                    <td class="whitespace-nowrap px-4 py-3 font-mono text-xs text-slate-600">${item.nomor_batch ? `#${escReturHtml(item.nomor_batch)}` : "-"}</td>
                    <td class="whitespace-nowrap px-4 py-3 text-center">
                        <button
                            type="button"
                            onclick="hapusItemRetur(${index})"
                            class="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-700 transition hover:bg-rose-600 hover:text-white"
                            title="Hapus item"
                        >
                            <i class="fa-solid fa-trash text-xs"></i>
                        </button>
                    </td>
                </tr>
            `;
        })
        .join("");
}

window.hapusItemRetur = function (index) {
    keranjangRetur.splice(index, 1);
    renderDrafRetur();
};

window.prosesSimpanRetur = async function () {
    if (keranjangRetur.length === 0) {
        alert("Draf item retur masih kosong!");
        return;
    }

    const fakturAsal = (document.getElementById("fakturAsal")?.value || "").trim();
    const alasanRetur = (document.getElementById("alasanRetur")?.value || "").trim();

    if (!fakturAsal || !alasanRetur) {
        alert("Nomor Faktur Penjualan Asal dan Alasan Retur wajib diisi!");
        return;
    }

    const userLogin = localStorage.getItem("user_apotek") || "Admin";

    const payload = {
        nomor_faktur_penjualan: fakturAsal,
        alasan: alasanRetur,
        user_penerima: userLogin,
        items: keranjangRetur,
    };

    try {
        const res = await fetch(`${window.API_URL}/retur-penjualan`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
        });

        const result = await res.json().catch(() => ({}));
        if (res.ok) {
            alert(
                "Retur penjualan berhasil diproses! Stok batch yang dipilih telah diperbarui."
            );
            keranjangRetur = [];
            renderDrafRetur();
            document.getElementById("fakturAsal").value = "";
            document.getElementById("alasanRetur").value = "";
        } else {
            const msg =
                typeof result.detail === "string"
                    ? result.detail
                    : "Terjadi kesalahan";
            alert(`Gagal memproses retur: ${msg}`);
        }
    } catch (e) {
        console.error(e);
        alert("Terjadi kesalahan koneksi ke server.");
    }
};

document.addEventListener("click", (event) => {
    const dropdown = document.getElementById("dropdownHasilObatRetur");
    const input = document.getElementById("inputCariObatRetur");
    if (!dropdown || dropdown.classList.contains("hidden")) return;
    if (!dropdown.contains(event.target) && event.target !== input) {
        dropdown.classList.add("hidden");
    }
});

window.toggleBatchDropdown();
window.muatMasterObatRetur();