/*
 * Komponen kontrol pagination bersama (server-side paging).
 * Dipakai halaman yang menerima envelope { items, total, halaman, ukuran, total_halaman }.
 * Contoh:
 *   window.renderKontrolHalaman({
 *       wadah: "paginationMasterObat",
 *       halaman: stateMasterObat.halaman,
 *       totalHalaman: stateMasterObat.totalHalaman,
 *       total: stateMasterObat.total,
 *       ukuran: stateMasterObat.ukuran, // kelipatan 10, default 10
 *       satuan: "obat",
 *       onGanti: (halamanBaru) => muatMasterObat(halamanBaru),
 *       onGantiUkuran: (ukuranBaru) => { stateMasterObat.ukuran = ukuranBaru; muatMasterObat(1); },
 *   });
 */
(function () {
    const KELAS_TOMBOL =
        "inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 transition hover:border-sky-300 hover:bg-sky-50 hover:text-sky-700 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-slate-200 disabled:hover:bg-white disabled:hover:text-slate-600";
    const KELAS_SELECT =
        "rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-semibold text-slate-600 transition hover:border-sky-300 focus:border-sky-400 focus:outline-none";

    /* Ukuran per halaman wajib kelipatan 10; default 10. */
    window.UKURAN_HALAMAN_BAWAAN = 10;
    window.PILIHAN_UKURAN_HALAMAN = [10, 20, 50, 100];

    function escHtmlPagination(nilai) {
        return String(nilai ?? "")
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#39;");
    }

    window.renderKontrolHalaman = function (opsi) {
        if (!opsi) return;
        const wadah =
            typeof opsi.wadah === "string"
                ? document.getElementById(opsi.wadah)
                : opsi.wadah;
        if (!wadah) return;

        const halaman = Math.max(1, Number(opsi.halaman) || 1);
        const totalHalaman = Math.max(1, Number(opsi.totalHalaman) || 1);
        const total = Math.max(0, Number(opsi.total) || 0);
        const onGanti = typeof opsi.onGanti === "function" ? opsi.onGanti : function () {};
        const onGantiUkuran =
            typeof opsi.onGantiUkuran === "function" ? opsi.onGantiUkuran : null;
        const satuan = opsi.satuan ? ` ${escHtmlPagination(opsi.satuan)}` : " data";
        const diAwal = halaman <= 1;
        const diAkhir = halaman >= totalHalaman;

        // Pilihan ukuran per halaman (kelipatan 10, default 10)
        let ukuran = Number(opsi.ukuran) || window.UKURAN_HALAMAN_BAWAAN;
        if (ukuran < 1) ukuran = window.UKURAN_HALAMAN_BAWAAN;
        const pilihan = (
            Array.isArray(opsi.pilihanUkuran) && opsi.pilihanUkuran.length
                ? opsi.pilihanUkuran
                : window.PILIHAN_UKURAN_HALAMAN
        )
            .map((nilai) => Number(nilai))
            .filter((nilai) => Number.isFinite(nilai) && nilai >= 1);
        if (!pilihan.includes(ukuran)) pilihan.push(ukuran);
        pilihan.sort((a, b) => a - b);
        const opsiUkuran = pilihan
            .map(
                (nilai) =>
                    `<option value="${nilai}" ${nilai === ukuran ? "selected" : ""}>${nilai}</option>`,
            )
            .join("");

        wadah.innerHTML = `
            <div class="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                <div class="flex flex-wrap items-center gap-2">
                    <span class="font-medium">
                        Total <strong class="text-slate-700">${total}</strong>${satuan}
                        <span class="mx-1 text-slate-300">&middot;</span>
                        Halaman <strong class="text-slate-700">${halaman}</strong> / ${totalHalaman}
                    </span>
                    ${
                        onGantiUkuran
                            ? `<label class="inline-flex items-center gap-1.5">
                        <select data-ukuran class="${KELAS_SELECT}" aria-label="Jumlah baris per halaman">${opsiUkuran}</select>
                        <span>/ halaman</span>
                    </label>`
                            : ""
                    }
                </div>
                <div class="inline-flex flex-wrap items-center gap-1.5">
                    <button type="button" data-nav="awal" ${diAwal ? "disabled" : ""} class="${KELAS_TOMBOL}">
                        <i class="fa-solid fa-angles-left"></i>
                        <span class="hidden sm:inline">Awal</span>
                    </button>
                    <button type="button" data-nav="sebelumnya" ${diAwal ? "disabled" : ""} class="${KELAS_TOMBOL}">
                        <i class="fa-solid fa-chevron-left"></i>
                        Sebelumnya
                    </button>
                    <button type="button" data-nav="berikutnya" ${diAkhir ? "disabled" : ""} class="${KELAS_TOMBOL}">
                        Berikutnya
                        <i class="fa-solid fa-chevron-right"></i>
                    </button>
                    <button type="button" data-nav="akhir" ${diAkhir ? "disabled" : ""} class="${KELAS_TOMBOL}">
                        <span class="hidden sm:inline">Akhir</span>
                        <i class="fa-solid fa-angles-right"></i>
                    </button>
                </div>
            </div>`;

        wadah.querySelectorAll("[data-nav]").forEach((tombol) => {
            tombol.addEventListener("click", () => {
                if (tombol.disabled) return;
                const aksi = tombol.getAttribute("data-nav");
                let tujuan = halaman;
                if (aksi === "awal") tujuan = 1;
                else if (aksi === "sebelumnya") tujuan = halaman - 1;
                else if (aksi === "berikutnya") tujuan = halaman + 1;
                else if (aksi === "akhir") tujuan = totalHalaman;

                if (tujuan < 1) tujuan = 1;
                if (tujuan > totalHalaman) tujuan = totalHalaman;
                if (tujuan !== halaman) onGanti(tujuan);
            });
        });

        const pilihUkuran = wadah.querySelector("[data-ukuran]");
        if (pilihUkuran && onGantiUkuran) {
            pilihUkuran.addEventListener("change", () => {
                const ukuranBaru = Number(pilihUkuran.value) || 0;
                if (!ukuranBaru || ukuranBaru === ukuran) return;
                // Ganti jumlah baris per halaman -> selalu mulai dari halaman 1
                onGantiUkuran(ukuranBaru);
            });
        }
    };

    /* Helper kecil: baca envelope pagination dengan aman. */
    window.ambilEnvelopeHalaman = function (payload, ukuranBawaan) {
        const data = payload && typeof payload === "object" ? payload : {};
        const items = Array.isArray(data.items) ? data.items : [];
        const total = Number(data.total) || 0;
        const halaman = Math.max(1, Number(data.halaman) || 1);
        const ukuran = Math.max(
            1,
            Number(data.ukuran) ||
                Number(ukuranBawaan) ||
                Number(window.UKURAN_HALAMAN_BAWAAN) ||
                10,
        );
        const totalHalaman = Math.max(
            1,
            Number(data.total_halaman) || Math.ceil(total / ukuran) || 1,
        );
        return { items, total, halaman, ukuran, totalHalaman };
    };
})();
