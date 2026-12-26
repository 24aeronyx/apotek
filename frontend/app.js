window.API_URL = window.API_URL || window.location.origin || "http://127.0.0.1:8000";

if (!localStorage.getItem("user_apotek")) {
  window.location.href = "login.html";
}
let keranjang = JSON.parse(localStorage.getItem("keranjang_apotek")) || [];
let daftarObatMaster = [];
window.selisihKembalian = 0;

// Escape teks sebelum dimasukkan ke innerHTML
function escTeks(nilai) {
  return String(nilai ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

async function muatDaftarObat() {
  try {
    const response = await fetch(`${window.API_URL}/obat`);
    const dataBackend = await response.json();
    
    daftarObatMaster = dataBackend.map(item => ({
      id: item.id,
      nama: item.nama,
      kategori: item.kategori,
      harga: item.harga_jual,
      stok: item.total_stok,
      gambar: item.gambar
    }));

    renderGrid(daftarObatMaster);
  } catch (error) {
    console.error("Gagal terhubung ke API:", error);
    document.getElementById("productGrid").innerHTML =
      '<p class="col-span-full text-center font-medium text-rose-600">Gagal memuat data dari server.</p>';
  }
}

function simpanKeranjang() {
  localStorage.setItem("keranjang_apotek", JSON.stringify(keranjang));
}

function renderGrid(data) {
  const grid = document.getElementById("productGrid");
  grid.innerHTML = "";

  if (!Array.isArray(data) || data.length === 0) {
    grid.innerHTML = `
      <div class="col-span-full flex flex-col items-center gap-2 rounded-card border border-slate-200 bg-slate-50 p-10 text-center">
        <i class="fa-solid fa-box-open text-4xl text-slate-400"></i>
        <h4 class="text-[15px] font-semibold text-slate-800">Belum Ada Produk</h4>
        <p class="text-[13px] text-slate-500">Tambahkan obat melalui menu Master Obat.</p>
      </div>
    `;
    return;
  }

  data.sort((a, b) => (a.stok === 0 ? 1 : 0) - (b.stok === 0 ? 1 : 0));

  data.forEach((obat) => {
    const itemDiKeranjang = keranjang.find((item) => item.id_obat === obat.id);
    const qtySekarang = itemDiKeranjang ? itemDiKeranjang.jumlah : 0;
    const stokTersedia = obat.stok - qtySekarang;
    const isHabis = obat.stok === 0;
    const namaObat = escTeks(obat.nama);

    const card = document.createElement("div");
    card.className = `flex h-[215px] flex-col justify-between rounded-xl border border-slate-200 bg-white p-2.5 shadow-card transition ${
      isHabis ? "opacity-70" : "hover:border-brand-300 hover:shadow-pop"
    }`;

    const bagianGambar =
      obat.gambar && obat.gambar.trim() !== "" && obat.gambar !== "null" && obat.gambar !== "undefined"
        ? `<div class="mb-1.5 flex h-[90px] items-center justify-center overflow-hidden rounded-lg bg-slate-100">
               <img src="${obat.gambar}" alt="${namaObat}" class="h-[90px] w-full object-cover"
                    onerror="this.parentElement.innerHTML='<i class=&quot;fa-solid fa-pills text-2xl text-slate-400&quot;></i>'">
           </div>`
        : `<div class="mb-1.5 flex h-[90px] items-center justify-center overflow-hidden rounded-lg bg-slate-100">
               <i class="fa-solid fa-pills text-2xl text-slate-400"></i>
           </div>`;

    const kelasTombolQty =
      "flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40";

    card.innerHTML = `
      <div>
        ${bagianGambar}
        <h4 class="truncate text-[13px] font-semibold text-slate-800" title="${namaObat}">${namaObat}</h4>
        <p class="text-xs font-bold text-brand-600">${formatRupiah(obat.harga)}</p>
        <p class="text-[11px] font-medium ${isHabis ? "text-rose-500" : "text-slate-500"}">
          ${isHabis ? "Stok Kosong" : "Sisa: " + obat.stok}
        </p>
      </div>

      <div class="mt-1.5 flex items-center justify-between gap-1 rounded-lg bg-slate-50 p-1">
        <button class="${kelasTombolQty}" onclick="ubahQtyCard(${obat.id}, '${obat.nama}', ${obat.harga}, -1, ${obat.stok})" ${qtySekarang === 0 ? "disabled" : ""}>
          <i class="fa-solid fa-minus text-[9px]"></i>
        </button>

        <input type="number" class="qty-input-custom" value="${qtySekarang}" min="0" max="${obat.stok}"
               oninput="ketikQtyCard(${obat.id}, '${obat.nama}', ${obat.harga}, this.value, ${obat.stok})">

        <button class="${kelasTombolQty}" onclick="ubahQtyCard(${obat.id}, '${obat.nama}', ${obat.harga}, 1, ${obat.stok})" ${stokTersedia <= 0 ? "disabled" : ""}>
          <i class="fa-solid fa-plus text-[9px]"></i>
        </button>
      </div>
    `;
    grid.appendChild(card);
  });
}

function filterObat() {
  const keyword = document.getElementById("searchInput").value.toLowerCase();
  const dataTerfilter = daftarObatMaster.filter((obat) =>
    obat.nama.toLowerCase().includes(keyword),
  );
  renderGrid(dataTerfilter);
}

function hitungKembalian() {
    const elTotal = document.getElementById("grandTotal");
    let grandTotal = 0;
    
    if (elTotal) {
        let rawText = elTotal.innerText.replace(/[^0-9]/g, '');
        grandTotal = parseInt(rawText) || 0;
    }

    const inputUang = document.getElementById("inputUangDiterima").value;
    const uangDiterima = parseFloat(inputUang) || 0;
    const labelKembalian = document.getElementById("labelKembalian");
    const btnProses = document.getElementById("btnProsesPembayaran");

    window.selisihKembalian = uangDiterima - grandTotal;

    if (uangDiterima === 0) {
        labelKembalian.innerText = "Rp 0";
        labelKembalian.style.color = "#7f8c8d";
        if (btnProses) { btnProses.disabled = false; btnProses.style.opacity = "1"; btnProses.style.cursor = "pointer"; }
    } else if (window.selisihKembalian < 0) {
        let kurang = Math.abs(window.selisihKembalian);
        labelKembalian.innerText = "Kurang Rp " + kurang.toLocaleString('id-ID');
        labelKembalian.style.color = "#e74c3c";
        if (btnProses) { btnProses.disabled = true; btnProses.style.opacity = "0.5"; btnProses.style.cursor = "not-allowed"; }
    } else {
        labelKembalian.innerText = "Rp " + window.selisihKembalian.toLocaleString('id-ID');
        labelKembalian.style.color = "#27ae60";
        if (btnProses) { btnProses.disabled = false; btnProses.style.opacity = "1"; btnProses.style.cursor = "pointer"; }
    }
}

function renderTabelKeranjang() {
  const tbody = document.querySelector("#tabelKeranjang tbody");
  tbody.innerHTML = "";

  if (keranjang.length === 0) {
    tbody.innerHTML = '<tr><td colspan="4" class="py-8 text-center text-slate-400">Keranjang belanja kosong</td></tr>';
    document.getElementById("grandTotal").innerText = formatRupiah(0);
    hitungKembalian();
    return;
  }

  let grandTotal = 0;

  keranjang.forEach((item, index) => {
    let subtotal = item.harga * item.jumlah;
    grandTotal += subtotal;

    tbody.innerHTML += `
        <tr>
            <td class="align-top">
                <span class="block font-semibold text-slate-800">${escTeks(item.nama)}</span>
                <small class="text-slate-500">${formatRupiah(item.harga)}</small>
            </td>
            <td class="text-center">
                <input type="number" value="${item.jumlah}" min="1" oninput="ubahJumlahModal(${index}, this.value)"
                       class="w-14 rounded-md border border-slate-200 px-2 py-1 text-center text-[13px] text-slate-800 outline-none focus:border-brand-500">
            </td>
            <td class="text-right font-medium text-slate-800">${formatRupiah(subtotal)}</td>
            <td class="text-center">
                <button onclick="hapusItem(${index})" class="rounded-md bg-rose-50 px-2 py-1 text-rose-500 transition-colors hover:bg-rose-100"><i class="fa-solid fa-trash"></i></button>
            </td>
        </tr>
    `;
  });

  document.getElementById("grandTotal").innerText = formatRupiah(grandTotal);
  hitungKembalian();
}

function ketikQtyCard(id, nama, harga, nilaiBaru, maxStok) {
  const indexAda = keranjang.findIndex((item) => item.id_obat === id);
  if (nilaiBaru === "" || nilaiBaru === null) {
    if (indexAda > -1) keranjang.splice(indexAda, 1);
    renderTabelKeranjang();
    return;
  }
  let jumlahBaru = parseInt(nilaiBaru) || 0;
  if (jumlahBaru > maxStok) { alert("Jumlah melebihi sisa stok!"); jumlahBaru = maxStok; }

  if (jumlahBaru === 0) {
    if (indexAda > -1) keranjang.splice(indexAda, 1);
  } else {
    if (indexAda > -1) { keranjang[indexAda].jumlah = jumlahBaru; }
    else { keranjang.push({ id_obat: id, nama: nama, harga: harga, jumlah: jumlahBaru }); }
  }
  renderTabelKeranjang();
}

document.addEventListener("blur", function(event) {
  if (event.target.classList.contains("qty-input-custom")) {
    if (event.target.value === "") {
      event.target.value = "0";
    }
  }
}, true);

function ubahQtyCard(id, nama, harga, perubahan, maxStok) {
  const indexAda = keranjang.findIndex((item) => item.id_obat === id);
  if (indexAda > -1) {
    let jumlahBaru = keranjang[indexAda].jumlah + perubahan;
    if (jumlahBaru > maxStok) { alert("Maksimal stok tercapai!"); return; }
    if (jumlahBaru <= 0) keranjang.splice(indexAda, 1);
    else keranjang[indexAda].jumlah = jumlahBaru;
  } else if (perubahan > 0 && maxStok > 0) {
    keranjang.push({ id_obat: id, nama: nama, harga: harga, jumlah: 1 });
  }
  renderTabelKeranjang();
  filterObat();
}

function ubahJumlahModal(index, nilaiBaru) {
  if (nilaiBaru === "") return;
  const jml = parseInt(nilaiBaru);
  if (!isNaN(jml) && jml > 0) {
    keranjang[index].jumlah = jml;
    renderTabelKeranjang();
  }
}

function hapusItem(index) {
  keranjang.splice(index, 1);
  renderTabelKeranjang();
  filterObat();
}

async function prosesTransaksi() {
  const pesanDiv = document.getElementById("pesan");
  pesanDiv.style.display = "block";

  if (keranjang.length === 0) {
    pesanDiv.style.color = "#e74c3c";
    pesanDiv.innerText = "Keranjang belanja kosong!";
    return;
  }

  if (window.selisihKembalian < 0) {
    pesanDiv.style.color = "#e74c3c";
    pesanDiv.innerText = "Uang pembayaran kurang!";
    return;
  }

  const kasirAktif = localStorage.getItem("user_apotek") || "admin";
  const uangTunaiVal = parseFloat(document.getElementById("inputUangDiterima").value) || 0;

  pesanDiv.style.color = "#f39c12";
  pesanDiv.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Memproses transaksi...';

  try {
    const response = await fetch(`${window.API_URL}/transaksi`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kasir: kasirAktif,
        keranjang: keranjang.map((item) => ({ id_obat: item.id_obat, jumlah: item.jumlah })),
      }),
    });

    const result = await response.json();

    if (response.ok) {
      pesanDiv.style.color = "#27ae60";
      pesanDiv.innerHTML = `<i class="fa-solid fa-circle-check"></i> Transaksi Sukses!`;

      document.getElementById("strukId").innerText = "#" + result.id_nota;
      document.getElementById("strukWaktu").innerText = new Date().toLocaleString("id-ID");
      document.getElementById("strukKasir").innerText = kasirAktif;

      let strukHtml = "";
      let grandTotalStruk = 0;
      keranjang.forEach((item) => {
        let sub = item.harga * item.jumlah;
        grandTotalStruk += sub;
        strukHtml += `<tr><td colspan="2">${item.nama}</td></tr><tr><td>${item.jumlah} x ${formatRupiah(item.harga)}</td><td style="text-align: right;">${formatRupiah(sub)}</td></tr>`;
      });

      document.getElementById("strukItemBody").innerHTML = strukHtml;
      document.getElementById("strukTotal").innerText = formatRupiah(grandTotalStruk);
      document.getElementById("strukTunai").innerText = formatRupiah(uangTunaiVal);
      document.getElementById("strukKembali").innerText = formatRupiah(window.selisihKembalian);

      cetakNotaStruk(result.id_nota, keranjang, grandTotalStruk, uangTunaiVal, window.selisihKembalian);

      // Reset kasir
      keranjang = [];
      localStorage.removeItem("keranjang_apotek");
      document.getElementById("inputUangDiterima").value = "";
      renderTabelKeranjang();
      await muatDaftarObat();
      setTimeout(() => pesanDiv.style.display = "none", 3000);
    } else {
      pesanDiv.style.color = "#e74c3c";
      pesanDiv.innerText = `Gagal: ${result.detail}`;
    }
  } catch (error) {
    pesanDiv.style.color = "#e74c3c";
    pesanDiv.innerText = `Error server: Pastikan API aktif!`;
  }
}

// Riwayat Transaksi
async function bukaRiwayat() {
  document.getElementById("riwayatModal").style.display = "flex";
  const tbody = document.querySelector("#tabelRiwayat tbody");
  tbody.innerHTML = '<tr><td colspan="5" class="py-6 text-center text-slate-400">Memuat data...</td></tr>';
  try {
    const response = await fetch(`${window.API_URL}/laporan/harian`);
    const data = await response.json();
    tbody.innerHTML = "";
    if (data.length === 0) {
      tbody.innerHTML = '<tr><td colspan="5" class="py-6 text-center text-slate-400">Belum ada riwayat.</td></tr>';
      return;
    }
    data.forEach((t) => {
      tbody.innerHTML += `<tr><td class="font-semibold text-slate-800">#${t.id_nota}</td><td>${escTeks(t.kasir)}</td><td class="whitespace-nowrap">${escTeks(t.waktu)}</td><td>${t.total_item} Item</td><td class="text-center"><button onclick="cetakUlang(${t.id_nota})" class="rounded-md bg-brand-600 px-2.5 py-1 text-white transition-colors hover:bg-brand-700"><i class="fa-solid fa-print"></i></button></td></tr>`;
    });
  } catch (e) {
    tbody.innerHTML = '<tr><td colspan="5" class="py-6 text-center text-rose-600">Gagal memuat riwayat.</td></tr>';
  }
}

function tutupRiwayat() { document.getElementById("riwayatModal").style.display = "none"; }

async function cetakUlang(idNota) {
  try {
    const res = await fetch(`${window.API_URL}/laporan/detail/${idNota}`);
    const data = await res.json();
    cetakNotaStruk(data.id_nota, data.keranjang, data.grand_total);
  } catch (e) { alert("Gagal cetak ulang nota."); }
}

function formatRupiah(angka) { return "Rp " + angka.toLocaleString("id-ID"); }
window.addEventListener('load', () => { if (document.getElementById("productGrid")) muatDaftarObat(); });

function initKasir() {
  if (document.getElementById("productGrid")) {
    muatDaftarObat();
    renderTabelKeranjang(); // Memuat kembali keranjang dari localStorage jika ada
  }
}

window.addEventListener('load', initKasir);

// Ekspos fungsi ke objek window agar router/sidebar aplikasi Anda bisa memanggilnya saat pindah menu
window.initKasir = initKasir;
