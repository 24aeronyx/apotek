window.API_URL = window.API_URL || window.location.origin || "http://127.0.0.1:8000";
let chartInstance = null;
const UKURAN_HALAMAN_DASHBOARD = 10;
const stateDashboard = { halaman: 1, total: 0, totalHalaman: 1, ukuran: UKURAN_HALAMAN_DASHBOARD };
const NAMA_BULAN_DASHBOARD = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];

window.initDashboard = function() {
    const sekarang = new Date();
    const filterBulan = document.getElementById('filterBulan');
    const filterTahun = document.getElementById('filterTahun');

    if (filterBulan) {
        filterBulan.value = sekarang.getMonth() + 1;
    }
    if (filterTahun) {
        filterTahun.value = sekarang.getFullYear();
    }

    muatDashboard(1);
};

function setTeksDashboard(id, nilai) {
    const el = document.getElementById(id);
    if (el) el.innerText = nilai;
}

function ambilPeriodeDashboard() {
    const bulan = parseInt(document.getElementById('filterBulan')?.value || '', 10);
    const tahun = parseInt(document.getElementById('filterTahun')?.value || '', 10);
    return {
        bulan: Number.isFinite(bulan) ? bulan : null,
        tahun: Number.isFinite(tahun) ? tahun : null,
    };
}

function tampilkanAlert(judul, pesan) {
    document.getElementById('alertTitle').innerText = judul;
    document.getElementById('alertMessage').innerText = pesan;
    document.getElementById('modalAlert').style.display = 'flex';
}

function tutupModalAlert() {
    document.getElementById('modalAlert').style.display = 'none';
}

async function muatDashboard(halaman = stateDashboard.halaman) {
    const tbodyLaporan = document.querySelector('#tabelLaporan tbody');
    const { bulan, tahun } = ambilPeriodeDashboard();
    const halamanTarget = Math.max(1, Number(halaman) || 1);
    const params = new URLSearchParams({
        halaman: String(halamanTarget),
        ukuran: String(stateDashboard.ukuran),
    });
    if (bulan) params.set('bulan', String(bulan));
    if (tahun) params.set('tahun', String(tahun));

    try {
        const response = await fetch(`${window.API_URL}/laporan/harian?${params.toString()}`);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const payload = await response.json();
        const envelope = window.ambilEnvelopeHalaman(payload, stateDashboard.ukuran);

        if (envelope.items.length === 0 && halamanTarget > envelope.totalHalaman) {
            return muatDashboard(envelope.totalHalaman);
        }

        stateDashboard.halaman = envelope.halaman;
        stateDashboard.total = envelope.total;
        stateDashboard.totalHalaman = envelope.totalHalaman;
        stateDashboard.ukuran = envelope.ukuran;

        const ringkasan = payload.ringkasan || {};
        setTeksDashboard('statTotalTransaksi', ringkasan.total_transaksi ?? envelope.total);
        setTeksDashboard('statTotalItem', ringkasan.total_item ?? 0);
        setTeksDashboard('statTotalOmzet', 'Rp ' + Number(ringkasan.total_omzet || 0).toLocaleString('id-ID'));
        setTeksDashboard('statTotalLaba', 'Rp ' + Number(ringkasan.total_laba || 0).toLocaleString('id-ID'));

        // Render halaman aktif tabel riwayat laporan
        if (tbodyLaporan) {
            if (envelope.items.length === 0) {
                const namaBulan = NAMA_BULAN_DASHBOARD[(bulan || 1) - 1] || '-';
                tbodyLaporan.innerHTML = `<tr><td colspan="6" class="px-4 py-6 text-center text-slate-400">Belum ada transaksi pada periode ${namaBulan} ${tahun || ''}.</td></tr>`;
            } else {
                tbodyLaporan.innerHTML = envelope.items.map(row => {
                    let labaRow = row.total_laba ?? row.perkiraan_laba ?? row.estimasi_laba ?? 0;
                    return `
                    <tr class="transition-colors hover:bg-slate-50/80">
                        <td class="px-4 py-3 font-semibold text-slate-800">#${row.id_nota}</td>
                        <td class="px-4 py-3">${row.kasir || '-'}</td>
                        <td class="px-4 py-3">${row.waktu || '-'}</td>
                        <td class="px-4 py-3">${row.total_item} Item</td>
                        <td class="px-4 py-3 text-right font-semibold text-slate-800">Rp ${(row.grand_total || 0).toLocaleString('id-ID')}</td>
                        <td class="px-4 py-3 text-right font-semibold text-emerald-700">Rp ${labaRow.toLocaleString('id-ID')}</td>
                    </tr>
                `;
                }).join('');
            }
        }

        renderPaginationDashboard();

        const grafik = Array.isArray(payload.grafik_harian) ? payload.grafik_harian : [];
        if (typeof Chart !== 'undefined') {
            renderGrafikOmzet(grafik.map(titik => titik.tanggal), grafik.map(titik => Number(titik.omzet) || 0));
        } else {
            console.warn('Chart.js belum tersedia, grafik tidak ditampilkan.');
        }

    } catch (error) {
        console.error("Gagal memuat dashboard:", error);
        if (tbodyLaporan) {
            tbodyLaporan.innerHTML = '<tr><td colspan="6" class="px-4 py-6 text-center text-rose-500">Gagal terhubung ke server backend.</td></tr>';
        }
    }
}

function renderPaginationDashboard() {
    if (typeof window.renderKontrolHalaman !== 'function') return;
    window.renderKontrolHalaman({
        wadah: 'paginationDashboard',
        halaman: stateDashboard.halaman,
        totalHalaman: stateDashboard.totalHalaman,
        total: stateDashboard.total,
        ukuran: stateDashboard.ukuran,
        satuan: 'transaksi',
        onGanti: (halamanBaru) => muatDashboard(halamanBaru),
        onGantiUkuran: (ukuranBaru) => {
            stateDashboard.ukuran = ukuranBaru;
            muatDashboard(1);
        },
    });
}

function renderGrafikOmzet(labels, dataOmzet) {
    if (typeof Chart === 'undefined') {
        return;
    }
    const ctx = document.getElementById('chartOmzet').getContext('2d');
    if (chartInstance) chartInstance.destroy();

    chartInstance = new Chart(ctx, {
        type: 'line',
        data: {
            labels: labels,
            datasets: [{
                label: 'Pendapatan Harian (Rp)',
                data: dataOmzet,
                backgroundColor: 'rgba(46, 204, 113, 0.2)',
                borderColor: '#2ecc71',
                borderWidth: 2,
                tension: 0.3,
                fill: true
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            scales: { y: { beginAtZero: true } }
        }
    });
}

function exportKeExcel() {
    const tableEl = document.getElementById('tabelLaporan');
    if (!tableEl) {
        tampilkanAlert("Informasi Ekspor", "Data tabel belum siap untuk diexport ke Excel.");
        return;
    }
    let tableHTML = tableEl.outerHTML;
    let blob = new Blob(['\ufeff' + tableHTML], { type: 'application/vnd.ms-excel' });
    let url = URL.createObjectURL(blob);
    let a = document.createElement('a');
    a.href = url;
    a.download = 'Laporan_Keuangan_Apotek.xls';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
}

function exportKePDF() {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();

    // --- 1. KOP SURAT / BRANDING PROFESIONAL ---
    doc.setFont("helvetica", "bold");
    doc.setFontSize(16);
    doc.setTextColor(41, 128, 185);
    doc.text("APOTEK SEHAT MANDIRI", 14, 18);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(127, 140, 141);
    doc.text("Jl. Kesehatan Raya No. 88, Telp: (021) 555-8989", 14, 24);
    doc.text("Email: support@apoteksehatmandiri.com | Website: www.apoteksehatmandiri.com", 14, 29);

    // Garis Pembatas Kop Surat
    doc.setLineWidth(0.8);
    doc.setDrawColor(41, 128, 185);
    doc.line(14, 33, 196, 33);

    // --- 2. JUDUL LAPORAN & PERIODE ---
    doc.setFont("helvetica", "bold");
    doc.setFontSize(13);
    doc.setTextColor(44, 62, 80);
    doc.text("LAPORAN RINGKASAN KEUANGAN & PENJUALAN", 14, 42);

    const bulanPilih = document.getElementById('filterBulan').options[document.getElementById('filterBulan').selectedIndex].text;
    const tahunPilih = document.getElementById('filterTahun').value;
    
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    doc.setTextColor(52, 73, 94);
    doc.text(`Periode Laporan : ${bulanPilih} ${tahunPilih}`, 14, 48);
    doc.text(`Waktu Cetak       : ${new Date().toLocaleString('id-ID')}`, 14, 54);

    // --- 3. AMBIL DATA DARI TABEL HTML ---
    const headers = [["ID Nota", "Kasir", "Waktu Transaksi", "Jumlah Item", "Grand Total", "Perkiraan Laba"]];
    const data = [];

    const rows = document.querySelectorAll("#tabelLaporan tbody tr");
    rows.forEach(row => {
        const cols = row.querySelectorAll("td");
        if (cols.length >= 6) {
            data.push([
                cols[0].innerText.trim(),
                cols[1].innerText.trim(),
                cols[2].innerText.trim(),
                cols[3].innerText.trim(),
                cols[4].innerText.trim(),
                cols[5].innerText.trim()
            ]);
        }
    });

    if (data.length === 0 || (data.length === 1 && data[0][0].includes("Belum ada"))) {
        tampilkanAlert("Informasi Ekspor", "Tidak ada data riwayat penjualan pada periode ini untuk diexport ke PDF.");
        return;
    }

    // --- 4. TABEL UTAMA DENGAN AUTOTABLE ---
    doc.autoTable({
        head: headers,
        body: data,
        startY: 60,
        theme: 'grid',
        headStyles: { fillColor: [41, 128, 185], textColor: [255, 255, 255], fontStyle: 'bold' },
        styles: { fontSize: 9, cellPadding: 5, textColor: [44, 62, 80] },
        columnStyles: {
            4: { halign: 'right', fontStyle: 'bold' },
            5: { halign: 'right', fontStyle: 'bold', textColor: [39, 174, 96] }
        }
    });

    // --- 5. TANDA TANGAN / OTORISASI DI BAGIAN BAWAH ---
    let finalY = doc.lastAutoTable.finalY + 15;
    
    if (finalY > 240) {
        doc.addPage();
        finalY = 20;
    }

    const pageWidth = doc.internal.pageSize.getWidth();
    
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    doc.setTextColor(44, 62, 80);
    doc.text("Mengetahui,", pageWidth - 50, finalY, { align: "center" });
    doc.text("Penanggung Jawab / Apoteker", pageWidth - 50, finalY + 5, { align: "center" });
    
    doc.line(pageWidth - 75, finalY + 28, pageWidth - 25, finalY + 28);
    
    doc.text("( .......................................... )", pageWidth - 50, finalY + 33, { align: "center" });

    // --- 6. PREVIEW PDF DI TAB BARU ---
    const pdfBlobUrl = doc.output('bloburl');
    window.open(pdfBlobUrl, '_blank');
}