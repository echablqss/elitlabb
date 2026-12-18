/* =====================================================================
   E-LIT LAB | elit-db.js
   Modul bersama: login siswa/guru, pilihan kelompok, dan penyimpanan data
   (kelompok + poster) ke Google Apps Script milikmu.

   LANGKAH SEKALI SAJA:
   1) Deploy kode Apps Script (file apps-script-elitlab.gs), salin URL web app-nya.
   2) Tempel URL itu di ELIT_DB_API di bawah ini.
   Selama ELIT_DB_API kosong, data hanya tersimpan di browser yang sama
   (mode lokal, cukup untuk uji coba).
   ===================================================================== */
(function (w) {
  var ELIT_DB_API = "https://script.google.com/macros/s/AKfycbyTyFE40cac6FPDdLHhl9OWDiAdiNNOXjj06fXNaBHjU6ximxNvAzGJJy3jFWeoh-lpng/exec"; // <-- TEMPEL URL APPS SCRIPT DI SINI, contoh: "https://script.google.com/macros/s/XXXX/exec"

  // Kode guru TIDAK disimpan di sini, hanya sidik jarinya (hash).
  var TEACHER_HASH = 2046780819456828;
  var NS = "elit.";

  function h53(str, seed) {
    seed = seed || 0;
    var h1 = 0xdeadbeef ^ seed, h2 = 0x41c6ce57 ^ seed;
    for (var i = 0, ch; i < str.length; i++) {
      ch = str.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return 4294967296 * (2097151 & h2) + (h1 >>> 0);
  }
  function lsGet(k, d) { try { var v = localStorage.getItem(NS + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }
  function lsSet(k, v) { try { localStorage.setItem(NS + k, JSON.stringify(v)); return true; } catch (e) { return false; } }
  function lsDel(k) { try { localStorage.removeItem(NS + k); } catch (e) {} }
  function pageName() { var p = location.pathname.split("/").pop(); return p || "index.html"; }

  var ELIT = {
    api: ELIT_DB_API,
    h53: h53,
    ready: function () { return !!ELIT_DB_API; },

    /* ---------- sesi ---------- */
    session: function () { var s = lsGet("session", null); return s && s.nama && s.kelas ? s : null; },
    isGuru: function () { return lsGet("guru", null) === TEACHER_HASH; },
    loginSiswa: function (nama, kelas) {
      nama = String(nama || "").trim().replace(/\s+/g, " ");
      kelas = String(kelas || "").trim().toUpperCase();
      if (!nama || !kelas) return false;
      var old = lsGet("session", null);
      var same = old && old.nama.toLowerCase() === nama.toLowerCase() && old.kelas === kelas;
      lsSet("session", { nama: nama, kelas: kelas, kelompok: same ? (old.kelompok || "") : "", t: Date.now() });
      lsDel("guru");
      this.send("login", { nama: nama, kelas: kelas });
      return true;
    },
    loginGuru: function (kode) {
      if (h53("elit-lab::" + String(kode || "").trim()) === TEACHER_HASH) { lsSet("guru", TEACHER_HASH); lsDel("session"); return true; }
      return false;
    },
    logout: function () { lsDel("session"); lsDel("guru"); },
    /* Halaman utama (index.html): tampilkan kotak login di atas halaman.
       Halaman lain: kembali ke index.html untuk login dulu. */
    guardSiswa: function () {
      var wantGuru = /[?&]role=guru/.test(location.search);
      if (this.session() && !wantGuru) return;
      var p = pageName();
      if (p === "index.html" || p === "") document.documentElement.classList.add("elit-lock");
      else location.replace("index.html?next=" + encodeURIComponent(p));
    },
    guardGuru: function () {
      if (!this.isGuru()) location.replace("index.html?role=guru&next=guru.html");
    },
    kelompok: function () { var s = this.session(); return s ? (s.kelompok || "") : ""; },
    setKelompok: function (n) {
      var s = this.session(); if (!s) return false;
      s.kelompok = String(n); lsSet("session", s);
      this.send("kelompok", { nama: s.nama, kelas: s.kelas, kelompok: String(n) });
      return true;
    },

    /* ---------- data ---------- */
    send: function (type, data) {
      var rec = Object.assign({ type: type, waktu: new Date().toISOString() }, data || {});
      // salinan lokal (untuk mode lokal dan tampilan cepat)
      var loc = lsGet("local." + type, []);
      var copy = Object.assign({}, rec);
      if (type === "poster" && rec.fileData) { copy.dataUrl = "data:" + (rec.mime || "image/jpeg") + ";base64," + rec.fileData; delete copy.fileData; }
      loc.push(copy);
      if (!lsSet("local." + type, loc) && type === "poster") { // kuota penuh: buang gambar lokal tertua
        loc.forEach(function (r, i) { if (i < loc.length - 1) delete r.dataUrl; });
        lsSet("local." + type, loc);
      }
      if (!ELIT_DB_API) return Promise.resolve({ ok: true, local: true, waktu: rec.waktu });
      return fetch(ELIT_DB_API, { method: "POST", mode: "no-cors", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(rec) })
        .then(function () { return { ok: true, waktu: rec.waktu }; })
        .catch(function (err) { return { ok: false, error: err, waktu: rec.waktu }; });
    },
    list: function (type) {
      var local = lsGet("local." + type, []);
      if (!ELIT_DB_API) return Promise.resolve({ rows: local, remote: false });
      return fetch(ELIT_DB_API + "?action=list&type=" + encodeURIComponent(type) + "&_=" + Date.now())
        .then(function (r) { return r.json(); })
        .then(function (j) {
          if (!j || !j.ok) throw new Error((j && j.error) || "respon tidak valid");
          return { rows: j.rows || [], remote: true };
        })
        .catch(function (err) { return { rows: local, remote: false, error: String(err) }; });
    },
    /* cek apakah record (berdasarkan waktu) sudah ada di server */
    confirm: function (type, waktu, tries, onDone) {
      if (!ELIT_DB_API) return onDone(false);
      var n = 0, self = this;
      (function poll() {
        n++;
        self.list(type).then(function (res) {
          if (res.remote && res.rows.some(function (r) { return String(r.waktu) === waktu; })) return onDone(true);
          if (n >= tries) return onDone(false);
          setTimeout(poll, 2500);
        });
      })();
    },
    posterSrc: function (r) {
      if (r.dataUrl) return r.dataUrl;
      if (r.fileId) return "https://drive.google.com/thumbnail?id=" + encodeURIComponent(r.fileId) + "&sz=w1200";
      return "";
    },
    posterFull: function (r) {
      if (r.dataUrl) return r.dataUrl;
      if (r.fileId) return "https://drive.google.com/uc?export=view&id=" + encodeURIComponent(r.fileId);
      return "";
    },
    /* kecilkan gambar poster -> JPEG base64 */
    readImage: function (file, maxSide, quality) {
      return new Promise(function (resolve, reject) {
        var fr = new FileReader();
        fr.onerror = function () { reject(new Error("Gagal membaca file")); };
        fr.onload = function () {
          var img = new Image();
          img.onerror = function () { reject(new Error("File bukan gambar yang valid")); };
          img.onload = function () {
            var s = Math.min(1, maxSide / Math.max(img.width, img.height));
            var c = document.createElement("canvas");
            c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
            var cx = c.getContext("2d"); cx.fillStyle = "#fff"; cx.fillRect(0, 0, c.width, c.height);
            cx.drawImage(img, 0, 0, c.width, c.height);
            var url = c.toDataURL("image/jpeg", quality);
            resolve({ dataUrl: url, base64: url.split(",")[1], width: c.width, height: c.height });
          };
          img.src = fr.result;
        };
        fr.readAsDataURL(file);
      });
    }
  };
  w.ELIT = ELIT;
})(window);
