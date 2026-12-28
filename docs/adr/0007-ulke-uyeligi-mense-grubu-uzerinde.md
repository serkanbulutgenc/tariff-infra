# Ülke eklenir; oranlar Menşe Grubu'nda kalır

Ziyaretçi GTİP sayfasında bir Ülke seçip o ülkeyi kapsayan sütunları görebilmelidir. Oranlar Ülke'ye değil Menşe Grubu'na bağlı kalır, çünkü kaynak listeler oranı sütun başına yayımlar. Ülke'nin kimliği (kod, ad) bütün Cetvel Sürümleri'nde ortaktır ve yalnızca dosyayla değişir; hangi Menşe Grubu'nda olduğu her Sürüm'e aittir, yıllık dosyadan yüklenir ve Yönetici tarafından Geçerli ile Taslak Sürüm'de panelden eklenip çıkarılabilir ([0006](0006-adlar-ve-oranlar-elle-duzeltilebilir.md)'daki Elle Düzeltme kuralları geçerlidir: import üstüne yazmaz, Düzeltme Kaydı tutulur). Üyelik, oranlara ve grup sözlüğüne dokunmadan yayınlanmış Geçerli Sürüm'e de yüklenebilir.

## Sonuçlar

- Bir Ülke bir GTİP'te birden çok Menşe Grubu'na girebilir (örn. Malezya: MLZ, TPS-OIC, D-8). Hepsi gösterilir; hangisinin uygulanacağına dair kural bulunmadığından en düşüğü seçilmez.
- `DÜ` kuralı GTİP başınadır: Ülke'nin gruplarından hiçbirinin o GTİP'te oran satırı yoksa `DÜ` gösterilir; `DÜ`'nün üye listesi yoktur.
- Üyelik verisi yüklenmemiş Sürüm'de ülke seçici gösterilmez.
- GTİP'te oranı olup üyesi boş bir grup varsa (örn. ÖTDÜ: EK-1'de bu gruba ülke yazılmamıştır) sayfa bu grup için listelenmiş ülke olmadığını söyler.
- [0002](0002-tarife-islemleri-panelden.md) gereği üyelik dosyası panelden de yüklenebilir (yıllık adımlarda ve yalnızca üyelik olarak); komutlar da kalır.
- Dipnotlar ve EK-1 sektör istisnaları kurala çevrilmez: dipnotlu satır kaynak metnini gösterir, istisna üyeliğin notu olur.
- Hesaplayıcıda Menşe Grubu yerine Ülke seçilir; hesap yine bir Menşe Grubu ile yapılır. Ülke'nin hesaplanabilir tek grubu kendiliğinden kullanılır, birden çoksa Ziyaretçi seçer. `DÜ` yalnızca Ziyaretçi'nin seçebileceği bir alternatiftir; Ülke hiçbir grupta değilse kendiliğinden kullanılır. Hesaplanamayan bir gruptan `DÜ`'ye geçilmez.
