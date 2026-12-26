window.API_URL = window.API_URL || window.location.origin || "http://127.0.0.1:8000";

if (!localStorage.getItem("user_apotek")) {
  window.location.href = "login.html";
}

let keranjang = JSON.parse(localStorage.getItem("keranjang_apotek")) || [];
let daftarObatMaster = [];
window.selisihKembalian = 0;

function escTeks(nilai) {
  return String(nilai ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function escJsString(nilai) {
  return String(nilai ?? "")
    .replace(/\\/g, "\\\\")
    .replace(/'/g, "\\'")
    .replace(/\r?\n/g, " ");
}

function setPesanKasir(tipe, html) {
  const pesanDiv = document.getElementById("pesan");
  if (!pesanDiv) return;

  pesanDiv.classList.remove(
    "hidden",
    "bg-emerald-50",
    "text-emerald-700",
    "bg-rose-50",
    "text-rose-700",
    "bg-amber-50",
    "text-amber-700"
  );

  if (tipe === "success") {
    pesanDiv.classList.add("bg-emerald-50", "text-emerald-700");
  } else if (tipe === "error") {
    pesanDiv.classList.add("bg-rose-50", "text-rose-700");
  } else {
    pesanDiv.classList.add("bg-amber-50", "text-amber-700");
  }

  pesanDiv.innerHTML = html;
}

function sembunyikanPesanKasir() {
  const pesanDiv = document.getElementById("pesan");
  if (pesanDiv) pesanDiv.classList.add("hidden");
}

function simpanKeranjang() {
  localStorage.setItem("keranjang_apotek", JSON.stringify(keranjang));
}

async function muatDaftarObat() {
  const grid = document.getElementById("productGrid");
  if (!grid) return;

  try {
    const response = await fetch(`${window.API_URL}/obat`);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const dataBackend = await response.json();

    daftarObatMaster = (Array.isArray(dataBackend) ? dataBackend : []).map((item) => ({
      id: item.id,
      nama: item.nama,
      kategori: item.kategori,
      harga: Number(item.harga_jual || 0),
      stok: Number(item.total_stok || 0),
      gambar: item.gambar,
    }));

    renderGrid(daftarObatMaster);
  } catch (error) {
    console.error("Gagal terhubung ke API:", error);
    grid.innerHTML =
      '<p class="col-span-full text-center font-medium text-rose-600">Gagal memuat data dari server.</p>';
  }
}

function renderGrid(data) {
  const grid = document.getElementById("productGrid");
  if (!grid) return;
  grid.innerHTML = "";

  if (!Array.isArray(data) || data.length === 0) {
    grid.innerHTML = `
      <div class="col-span-full flex flex-col items-center gap-2 rounded-3xl border border-slate-200 bg-slate-50 p-10 text-center">
        <i class="fa-solid fa-box-open text-4xl text-slate-400"></i>
        <h4 class="text-[15px] font-semibold text-slate-800">Belum Ada Produk</h4>
        <p class="text-[13px] text-slate-500">Tambahkan obat melalui menu Master Obat.</p>
      </div>
    `;
    return;
  }

  const sorted = [...data].sort((a, b) => (a.stok === 0 ? 1 : 0) - (b.stok === 0 ? 1 : 0));

  sorted.forEach((obat) => {
    const itemDiKeranjang = keranjang.find((item) => item.id_obat === obat.id);
    const qtySekarang = itemDiKeranjang ? itemDiKeranjang.jumlah : 0;
    const stokTersedia = Math.max(0, obat.stok - qtySekarang);
    const isHabis = obat.stok === 0;
    const namaObat = escTeks(obat.nama);
    const namaJs = escJsString(obat.nama);

    const card = document.createElement("div");
    card.className = `flex h-[215px] flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-2.5 shadow-[0_6px_20px_-16px_rgba(15,23,42,0.2)] transition ${
      isHabis ? "opacity-70" : "hover:border-emerald-300 hover:shadow-md"
    }`;

    const gambarValid =
      obat.gambar &&
      String(obat.gambar).trim() !== "" &&
      obat.gambar !== "null" &&
      obat.gambar !== "undefined";

    const bagianGambar = gambarValid
      ? `<div class="mb-1.5 flex h-[90px] items-center justify-center overflow-hidden rounded-xl bg-slate-100">
           <img src="${escTeks(obat.gambar)}" alt="${namaObat}" class="h-[90px] w-full object-cover"
                onerror="this.parentElement.innerHTML='<i class=&quot;fa-solid fa-pills text-2xl text-slate-400&quot;></i>'">
         </div>`
      : `<div class="mb-1.5 flex h-[90px] items-center justify-center overflow-hidden rounded-xl bg-slate-100">
           <i class="fa-solid fa-pills text-2xl text-slate-400"></i>
         </div>`;

    const kelasTombolQty =
      "flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40";

    card.innerHTML = `
      <div>
        ${bagianGambar}
        <h4 class="truncate text-[13px] font-semibold text-slate-800" title="${namaObat}">${namaObat}</h4>
        <p class="text-xs font-bold text-emerald-700">${formatRupiah(obat.harga)}</p>
        <p class="text-[11px] font-medium ${isHabis ? "text-rose-500" : "text-slate-500"}">
          ${isHabis ? "Stok Kosong" : "Sisa: " + obat.stok}
        </p>
      </div>

      <div class="mt-1.5 flex items-center justify-between gap-1 rounded-xl bg-slate-50 p-1">
        <button type="button" class="${kelasTombolQty}" onclick="ubahQtyCard(${obat.id}, '${namaJs}', ${obat.harga}, -1, ${obat.stok})" ${qtySekarang === 0 ? "disabled" : ""}>
          <i class="fa-solid fa-minus text-[9px]"></i>
        </button>

        <input type="number" class="qty-input-custom w-12 rounded-md border border-slate-200 bg-white px-1 py-0.5 text-center text-xs font-semibold text-slate-800 outline-none focus:border-emerald-600" value="${qtySekarang}" min="0" max="${obat.stok}"
               oninput="ketikQtyCard(${obat.id}, '${namaJs}', ${obat.harga}, this.value, ${obat.stok})">

        <button type="button" class="${kelasTombolQty}" onclick="ubahQtyCard(${obat.id}, '${namaJs}', ${obat.harga}, 1, ${obat.stok})" ${stokTersedia <= 0 ? "disabled" : ""}>
          <i class="fa-solid fa-plus text-[9px]"></i>
        </button>
      </div>
    `;
    grid.appendChild(card);
  });
}

function filterObat() {
  const keyword = (document.getElementById("searchInput")?.value || "").toLowerCase();
  const dataTerfilter = daftarObatMaster.filter((obat) =>
    (obat.nama || "").toLowerCase().includes(keyword)
  );
  renderGrid(dataTerfilter);
}

function hitungKembalian() {
  const elTotal = document.getElementById("grandTotal");
  let grandTotal = 0;

  if (elTotal) {
    const rawText = elTotal.innerText.replace(/[^0-9]/g, "");
    grandTotal = parseInt(rawText, 10) || 0;
  }

  const inputUang = document.getElementById("inputUangDiterima")?.value || "";
  const uangDiterima = parseFloat(inputUang) || 0;
  const labelKembalian = document.getElementById("labelKembalian");
  const btnProses = document.getElementById("btnProsesPembayaran");

  window.selisihKembalian = uangDiterima - grandTotal;

  if (!labelKembalian) return;

  labelKembalian.classList.remove("text-slate-400", "text-rose-600", "text-emerald-700");

  if (uangDiterima === 0) {
    labelKembalian.innerText = "Rp 0";
    labelKembalian.classList.add("text-slate-400");
    if (btnProses) btnProses.disabled = false;
  } else if (window.selisihKembalian < 0) {
    const kurang = Math.abs(window.selisihKembalian);
    labelKembalian.innerText = "Kurang Rp " + kurang.toLocaleString("id-ID");
    labelKembalian.classList.add("text-rose-600");
    if (btnProses) btnProses.disabled = true;
  } else {
    labelKembalian.innerText = "Rp " + window.selisihKembalian.toLocaleString("id-ID");
    labelKembalian.classList.add("text-emerald-700");
    if (btnProses) btnProses.disabled = false;
  }
}

function renderTabelKeranjang() {
  const tbody = document.querySelector("#tabelKeranjang tbody");
  if (!tbody) return;
  tbody.innerHTML = "";

  if (keranjang.length === 0) {
    tbody.innerHTML =
      '<tr><td colspan="4" class="py-8 text-center text-slate-400">Keranjang belanja kosong</td></tr>';
    const elTotal = document.getElementById("grandTotal");
    if (elTotal) elTotal.innerText = formatRupiah(0);
    hitungKembalian();
    return;
  }

  let grandTotal = 0;

  keranjang.forEach((item, index) => {
    const subtotal = item.harga * item.jumlah;
    grandTotal += subtotal;

    tbody.innerHTML += `
      <tr>
        <td class="px-3 py-2.5 align-top">
          <span class="block font-semibold text-slate-800">${escTeks(item.nama)}</span>
          <small class="text-slate-500">${formatRupiah(item.harga)}</small>
        </td>
        <td class="px-2 py-2.5 text-center">
          <input type="number" value="${item.jumlah}" min="1" oninput="ubahJumlahModal(${index}, this.value)"
                 class="w-14 rounded-lg border border-slate-200 px-2 py-1 text-center text-[13px] text-slate-800 outline-none focus:border-emerald-600">
        </td>
        <td class="px-3 py-2.5 text-right font-semibold text-slate-800">${formatRupiah(subtotal)}</td>
        <td class="px-2 py-2.5 text-center">
          <button type="button" onclick="hapusItem(${index})" class="cursor-pointer rounded-lg bg-rose-50 px-2 py-1 text-rose-600 transition-colors hover:bg-rose-100">
            <i class="fa-solid fa-trash"></i>
          </button>
        </td>
      </tr>
    `;
  });

  const elTotal = document.getElementById("grandTotal");
  if (elTotal) elTotal.innerText = formatRupiah(grandTotal);
  hitungKembalian();
}

function ketikQtyCard(id, nama, harga, nilaiBaru, maxStok) {
  const indexAda = keranjang.findIndex((item) => item.id_obat === id);
  if (nilaiBaru === "" || nilaiBaru === null) {
    if (indexAda > -1) keranjang.splice(indexAda, 1);
    simpanKeranjang();
    renderTabelKeranjang();
    return;
  }

  let jumlahBaru = parseInt(nilaiBaru, 10) || 0;
  if (jumlahBaru > maxStok) {
    alert("Jumlah melebihi sisa stok!");
    jumlahBaru = maxStok;
  }

  if (jumlahBaru <= 0) {
    if (indexAda > -1) keranjang.splice(indexAda, 1);
  } else if (indexAda > -1) {
    keranjang[indexAda].jumlah = jumlahBaru;
  } else {
    keranjang.push({ id_obat: id, nama, harga, jumlah: jumlahBaru });
  }

  simpanKeranjang();
  renderTabelKeranjang();
}

document.addEventListener(
  "blur",
  function (event) {
    if (event.target.classList.contains("qty-input-custom") && event.target.value === "") {
      event.target.value = "0";
    }
  },
  true
);

function ubahQtyCard(id, nama, harga, perubahan, maxStok) {
  const indexAda = keranjang.findIndex((item) => item.id_obat === id);
  if (indexAda > -1) {
    const jumlahBaru = keranjang[indexAda].jumlah + perubahan;
    if (jumlahBaru > maxStok) {
      alert("Maksimal stok tercapai!");
      return;
    }
    if (jumlahBaru <= 0) keranjang.splice(indexAda, 1);
    else keranjang[indexAda].jumlah = jumlahBaru;
  } else if (perubahan > 0 && maxStok > 0) {
    keranjang.push({ id_obat: id, nama, harga, jumlah: 1 });
  }

  simpanKeranjang();
  renderTabelKeranjang();
  filterObat();
}

function ubahJumlahModal(index, nilaiBaru) {
  if (nilaiBaru === "") return;
  const jml = parseInt(nilaiBaru, 10);
  if (!Number.isNaN(jml) && jml > 0) {
    const master = daftarObatMaster.find((o) => o.id === keranjang[index]?.id_obat);
    if (master && jml > master.stok) {
      alert("Jumlah melebihi sisa stok!");
      keranjang[index].jumlah = master.stok;
    } else {
      keranjang[index].jumlah = jml;
    }
    simpanKeranjang();
    renderTabelKeranjang();
    filterObat();
  }
}

function hapusItem(index) {
  keranjang.splice(index, 1);
  simpanKeranjang();
  renderTabelKeranjang();
  filterObat();
}

async function prosesTransaksi() {
  if (keranjang.length === 0) {
    setPesanKasir("error", "Keranjang belanja kosong!");
    return;
  }

  if (window.selisihKembalian < 0) {
    setPesanKasir("error", "Uang pembayaran kurang!");
    return;
  }

  const kasirAktif = (function () {
    const namaKasir = localStorage.getItem("nama_apotek") || localStorage.getItem("user_apotek") || "admin";
    const nikKasir = localStorage.getItem("nik_apotek") || "";
    return nikKasir ? `${namaKasir} (${nikKasir})` : namaKasir;
  })();
  const uangTunaiVal = parseFloat(document.getElementById("inputUangDiterima")?.value || "0") || 0;

  setPesanKasir("info", '<i class="fa-solid fa-spinner fa-spin"></i> Memproses transaksi...');

  try {
    const response = await fetch(`${window.API_URL}/transaksi`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kasir: kasirAktif,
        keranjang: keranjang.map((item) => ({ id_obat: item.id_obat, jumlah: item.jumlah })),
      }),
    });

    const result = await response.json().catch(() => ({}));

    if (response.ok) {
      setPesanKasir("success", '<i class="fa-solid fa-circle-check"></i> Transaksi Sukses!');

      const snapshotItems = [...keranjang];
      let grandTotalStruk = 0;
      let strukHtml = "";

      snapshotItems.forEach((item) => {
        const sub = item.harga * item.jumlah;
        grandTotalStruk += sub;
        strukHtml += `<tr><td colspan="2">${escTeks(item.nama)}</td></tr><tr><td>${item.jumlah} x ${formatRupiah(item.harga)}</td><td style="text-align: right;">${formatRupiah(sub)}</td></tr>`;
      });

      const elStrukId = document.getElementById("strukId");
      const elStrukWaktu = document.getElementById("strukWaktu");
      const elStrukKasir = document.getElementById("strukKasir");
      const elStrukBody = document.getElementById("strukItemBody");
      const elStrukTotal = document.getElementById("strukTotal");
      const elStrukTunai = document.getElementById("strukTunai");
      const elStrukKembali = document.getElementById("strukKembali");

      if (elStrukId) elStrukId.innerText = "#" + result.id_nota;
      if (elStrukWaktu) elStrukWaktu.innerText = new Date().toLocaleString("id-ID");
      if (elStrukKasir) elStrukKasir.innerText = kasirAktif;
      if (elStrukBody) elStrukBody.innerHTML = strukHtml;
      if (elStrukTotal) elStrukTotal.innerText = formatRupiah(grandTotalStruk);
      if (elStrukTunai) elStrukTunai.innerText = formatRupiah(uangTunaiVal);
      if (elStrukKembali) elStrukKembali.innerText = formatRupiah(window.selisihKembalian);

      if (typeof cetakNotaStruk === "function") {
        cetakNotaStruk(
          result.id_nota,
          snapshotItems,
          grandTotalStruk,
          uangTunaiVal,
          window.selisihKembalian
        );
      }

      keranjang = [];
      localStorage.removeItem("keranjang_apotek");
      const inputTunai = document.getElementById("inputUangDiterima");
      if (inputTunai) inputTunai.value = "";
      renderTabelKeranjang();
      await muatDaftarObat();
      setTimeout(sembunyikanPesanKasir, 3000);
    } else {
      setPesanKasir("error", `Gagal: ${escTeks(result.detail || "Terjadi kesalahan")}`);
    }
  } catch (error) {
    console.error(error);
    setPesanKasir("error", "Error server: Pastikan API aktif!");
  }
}

const UKURAN_HALAMAN_RIWAYAT = 10;
let ukuranHalamanRiwayat = UKURAN_HALAMAN_RIWAYAT;

async function bukaRiwayat(halaman = 1) {
  const modal = document.getElementById("riwayatModal");
  if (modal) {
    modal.classList.remove("hidden");
    modal.classList.add("flex");
  }

  const tbody = document.querySelector("#tabelRiwayat tbody");
  if (!tbody) return;
  tbody.innerHTML =
    '<tr><td colspan="5" class="py-6 text-center text-slate-400">Memuat data...</td></tr>';

  const halamanTarget = Math.max(1, Number(halaman) || 1);

  try {
    const response = await fetch(
      `${window.API_URL}/laporan/harian?halaman=${halamanTarget}&ukuran=${ukuranHalamanRiwayat}`,
    );
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const payload = await response.json();
    const envelope = window.ambilEnvelopeHalaman(payload, ukuranHalamanRiwayat);

    // Halaman aktif bisa saja sudah kosong (misal data berkurang) -> mundur ke halaman terakhir
    if (envelope.items.length === 0 && halamanTarget > envelope.totalHalaman) {
      return bukaRiwayat(envelope.totalHalaman);
    }

    if (envelope.items.length === 0) {
      tbody.innerHTML =
        '<tr><td colspan="5" class="py-6 text-center text-slate-400">Belum ada riwayat.</td></tr>';
      renderKontrolHalamanRiwayat(envelope);
      return;
    }

    tbody.innerHTML = envelope.items
      .map(
        (t) => `
        <tr>
          <td class="px-4 py-3 font-semibold text-slate-800">#${Number(t.id_nota)}</td>
          <td class="px-4 py-3">${escTeks(t.kasir)}</td>
          <td class="whitespace-nowrap px-4 py-3">${escTeks(t.waktu)}</td>
          <td class="px-4 py-3 text-center">${Number(t.total_item || 0)} Item</td>
          <td class="px-4 py-3 text-center">
            <button type="button" onclick="cetakUlang(${Number(t.id_nota)})" class="cursor-pointer rounded-lg bg-emerald-600 px-2.5 py-1 text-white transition-colors hover:bg-emerald-700">
              <i class="fa-solid fa-print"></i>
            </button>
          </td>
        </tr>
      `,
      )
      .join("");

    renderKontrolHalamanRiwayat(envelope);
  } catch (e) {
    console.error(e);
    tbody.innerHTML =
      '<tr><td colspan="5" class="py-6 text-center text-rose-600">Gagal memuat riwayat.</td></tr>';
  }
}

function renderKontrolHalamanRiwayat(envelope) {
  if (typeof window.renderKontrolHalaman !== "function") return;
  window.renderKontrolHalaman({
    wadah: "paginationRiwayat",
    halaman: envelope.halaman,
    totalHalaman: envelope.totalHalaman,
    total: envelope.total,
    ukuran: envelope.ukuran,
    satuan: "transaksi",
    onGanti: (halamanBaru) => bukaRiwayat(halamanBaru),
    onGantiUkuran: (ukuranBaru) => {
      ukuranHalamanRiwayat = ukuranBaru;
      bukaRiwayat(1);
    },
  });
}

function tutupRiwayat() {
  const modal = document.getElementById("riwayatModal");
  if (modal) {
    modal.classList.add("hidden");
    modal.classList.remove("flex");
  }
}

async function cetakUlang(idNota) {
  try {
    const res = await fetch(`${window.API_URL}/laporan/detail/${idNota}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (typeof cetakNotaStruk === "function") {
      cetakNotaStruk(data.id_nota, data.keranjang, data.grand_total);
    }
  } catch (e) {
    console.error(e);
    alert("Gagal cetak ulang nota.");
  }
}

function formatRupiah(angka) {
  return "Rp " + Number(angka || 0).toLocaleString("id-ID");
}

function initKasir() {
  if (document.getElementById("productGrid")) {
    muatDaftarObat();
    renderTabelKeranjang();
  }
}

window.addEventListener("load", initKasir);
window.initKasir = initKasir;