# Oran verisi kaynakları: İthalat Rejimi Kararı ekleri ve TGTC dosyalarının yapısı

Kapsam: issue #2 (wayfinder:research). Bu belge karar vermez; yalnızca kaynak dosyaların yapısını ve çıkarılabilir olguları özetler. Kaynak dosya içeriği buraya kopyalanmamıştır; yalnızca sütun/sayfa yapısı, sayılar ve kısa kod/oran örnekleri verilmiştir.

Yöntem: tüm dosyalar salt okunur açılıp (openpyxl, xlrd, python-docx) programatik olarak profillendi; sayılar ayrıştırıcı çıktısıdır. "Olgu" ile "yorum" ayrımı için yorumlar açıkça **(yorum)** etiketiyle işaretlendi.

## 1. Özet yanıt

1. **GV (gümrük vergisi) oranları var ve 12 haneli GTİP düzeyinde, menşe/ülke grubu sütunlu.** I, II (tarım), II (sanayi), III, IV sayılı listeler birlikte tarife ağacındaki 12 haneli yaprakların **15.640'ından 15.637'sini birebir** (üçünü 10 haneli üst koda `00` ekleyerek) kapsar; listeler birbirini **çakıştırmaz** (aynı koda iki liste düşmez). Yani her yaprak için tam olarak bir "ana liste" satırı bulunur.
2. **"Diğer ülkeler" (DÜ) sütunu üçüncü ülke / genel GV oranıdır** (I, II-tarım, III, IV listelerinde `DÜ`; II-sanayi listesinde 7. sütun, belge "7: Diğer Ülkeler" diye tanımlıyor). Tercihli oranlar ülke-grubu sütunlarında. Menşe grubu seçimli MVP için ana yapı budur.
3. **KDV ve DV (damga vergisi) bu dosyaların hiçbirinde yok; "İGV" etiketli hiçbir sütun/alan da yok.** Anahtar sözcük taramasında (ilave, KDV, katma değer, damga, ÖTV, DFİF, gözetim, korunma, damping) vergi anlamında eşleşme çıkmadı. Dosyalarda ayrı bir yükümlülük olarak **"ek mali yükümlülük" (EMY)** var (IV ve III sayılı listelerde sütun, I/II'de dipnot; 71. fasıl dipnotu ayrıca "Bazı Ürünlerin İthalatında Ek Mali Yükümlülük Uygulanmasına Dair Karar"a atıf yapıyor). **EMY'nin MVP'deki "İGV" kavramının yasal karşılığı olup olmadığı dosyalardan çıkarılamaz ve doğrulanmalıdır** (bkz. açık soru 1).
4. **TGTC (Türk Gümrük Tarife Cetveli) dosyalarındaki oran sütunu uygulanmaz.** `açıklamalar.xls` bunu açıkça söylüyor: sütun 474 sayılı Kanun'un "kanuni" haddidir ve "uygulamada sadece Pozisyon No, Eşyanın Tanımı ve Ölçü Birimi sütunları esas alınacaktır". Uygulanan oranlar İthalat Rejimi Kararı listelerindedir.
5. **Her satır temiz bir sayı değildir.** II-sanayi'de oran hücrelerinin ~%98,5'i, I'de tamamı düz sayıdır, ancak (a) dipnotlar belirli koşullarda oranı değiştirir (nihai kullanım, belirli ülke, tarih), (b) II-tarım ve II-sanayi'de bileşik/spesifik vergiler (Euro/hl, MIN/MAX, EUR/kg) metin olarak yazılmış, (c) III sayılı listede tarım payı bileşime bağlı (Tablo 1/Tablo 2) ve GTİP'ten tek başına hesaplanamaz.
6. **Geçerlilik tarihi yok ya da dolaylı:** satır bazında yürürlük tarihi sütunu yalnızca V sayılı listede (gözden geçirme tarihi) var; geri kalan tarihler dipnot metinlerinde gömülü (örn. "30 Nisan 2026'ya kadar"). Kararın yürürlük/Resmî Gazete bilgisi dosyalarda yok.

## 2. Dosya envanteri

Dizin: `Import_Regime_Decision_2026/` (İthalat Rejimi Kararı ekleri) ve `Turkish_Custom_Tariff_List_2026/` (tarife cetveli). Aşağıda kısaltmalar `İçindekiler ve Kısaltmalar.docx` belgesindendir.

### 2.1 İthalat Rejimi Kararı listeleri

Sütun düzeni her listede sabit; sütun başlıkları çok satırlı birleşik hücrelerde olduğu için ayrıştırıcıda **konuma göre** eşleme gerekiyor.

| Dosya | Anlam (belgenin kendi başlığı) | Kapsadığı fasıllar | Satır (GTİP) | Oran sütunları (GV, %) |
|---|---|---|---|---|
| `I sayılı Liste.xlsx` | Tarım ürünleri | 1, 2, 4-13, 15-24, 35, 45, 53 (19 sayfa; 3. fasıl yok) | 2.251 | 12: AB/BK, GÜR, B-HER, G.KORE, MLZ, SNG, KOS, VNZ, BAE, TPS-OIC, D-8, **DÜ** |
| `II sayılı Liste (04-24.Fasıllar).xlsx` | Tarım ürünleri (4, 5, 9, 13, 14, 15, 17-22, 24. fasıllar) | tek sayfa | 263 | 9: AB/B-HER/BK/EFTA/F.ADA/G.KORE/MLZ, KOS, SNG, VNZ, BAE, EAGÜ, ÖTDÜ, GYÜ, **DÜ** |
| `II Sayılı Liste (25-26 ... 86-89)` (8 dosya) | Sanayi ürünleri, 25-97. fasıllar | 25-97 (77 hariç, 98 yok) | 12.468 | 7: **1** (AB, EFTA, STA ülkeleri), **2** (Katar), **3** (BAE), **4** EAGÜ, **5** ÖTDÜ, **6** GYÜ, **7 = DÜ** |
| `III sayılı Liste.xlsx` | İşlenmiş tarım ürünleri (4, 7, 15, 17-22, 29, 33, 35, 38) | tek sayfa | 198 | GV: 12 sütun (AB/BK/B-HER/EFTA/F.ADA, G.KORE, MLZ, SNG, KOS, İRAN, VNZ, BAE, EAGÜ, ÖTDÜ, GYÜ, **DÜ**); ek blok **"tarım payı" (EUR/100 kg/net)**: 9 sütun |
| `IV sayılı Liste.xlsx` | Balıkçılık ve su ürünleri (2, 3, 15, 16, 23) | tek sayfa (+ boş `Module1`) | 569 | GV: 11 (EFTA/B-HER/F.ADA, AB/BK, G.KORE, MLZ, SNG, KOS, VNZ, BAE, TPS-OIC, D-8, **DÜ**) + **EMY (%)**: 11 sütun |
| `V Sayılı Liste.xlsx` | Gümrük vergisi **askıya alınan** sanayi ürünleri | 8 haneli GTP, çoğunlukla kimya | ~2.100 satır | tek `GV (%)` sütunu (çoğu 0; 1,3-3,2 gibi birkaçı) + gözden geçirme tarihi |
| `VI Sayılı Liste.xlsx` | Nihai kullanım: **sivil hava taşıtlarında** kullanılacak ürünler | 4-10 haneli karışık | 39 satır | tek `GV (%)` (0) |
| `VII sayılı Liste.xlsx` | Nihai kullanım: indirimli GV'li **tarım ürünleri** | 3, 15, 17, 20. fasıllar ağırlıklı | 119 satır (9 mükerrer kod) | tek `GV (%)` (çoğu 0; birkaçı 10/20/30/35) + "üretilecek nihai ürün" |
| `EK-1.xlsx` | GTS (Genelleştirilmiş Tercihler Sistemi) ülkeleri: A GYÜ, B ÖTDÜ, C EAGÜ | ülke adı + "hariç sektörler" | ~35 satır (iki sütunlu) | oran yok |
| `EK-2.xls` | GYÜ ürün grubu listesi (H: hassas, HO: hassas olmayan) | bölüm/fasıl/GTİP düzeyi | ~450 satır | oran yok, grup etiketi |
| `EK-3.xls` | ÖTDÜ ürün grubu listesi | aynı biçim | ~320 satır | oran yok |
| `EK-4.xls` | EAGÜ ürün grubu listesi | fasıl düzeyi ("04. Fasıl*") | ~80 satır | oran yok; "Ürün Grubu / du / ab gts vergi / TR GTS / AB GTS" sütunları neredeyse boş |
| `Tablo I Bileşim Tablosu.xls` | III sayılı liste bileşim tablosu: süt yağı/süt proteini/nişasta/şeker bantlarından kod numarası (7000...) | 40 satır | | oran yok, **kod numarası** |
| `Tablo 2.doc` (eski Word, ikili .doc) | III sayılı liste tarım payı tablosu: kod numarası (7000...) -> T1 ve T2 (EUR/100 kg/net) | 13 sayfa | yüzlerce kod | T1, T2 |
| `İçindekiler ve Kısaltmalar.docx` | içindekiler + kısaltma/sütun anahtarı | | | menşe grubu tanımları |

Notlar:
- II-sanayi dosyaları: `25-26`, `27-40`, `41-43`, `44-49`, `50-67`, `68-83`, `84-85-90-97` (84,85,90-97 sayfaları), `86-89`. Fasıl başına bir sayfa; sütun hizası dosyalar arasında hafif değişiyor (birleşik hücre konumları), ama veri hücreleri hep 7 sütun.
- İki satırlı/çok satırlı başlıklarda sütun adı kimi dosyada rakam (1..7), kimi dosyada kısaltma. Rakamlı sütunların anlamı yalnızca `İçindekiler ve Kısaltmalar.docx` tablosunda.

### 2.2 Tarife cetveli dosyaları (`Turkish_Custom_Tariff_List_2026/`)

| Dosya | İçerik | Yapı |
|---|---|---|
| `2026 TGTC/NN fasıl 2025|2026.xls` (99 dosya; 55. fasıl hem .xls hem .xlsx) | Fasıl bazında tarife pozisyonu, tanım, ölçü birimi, **474 vergi haddi** | Sütunlar: Pozisyon No (4.2.2.2.2 noktalı, 12 hane), Eşyanın Tanımı, Ölçü Birimi, 474 Vergi Haddi. 21 dosyada ikinci bir sayfa var (bkz. aşağı). Dosya adlarında 2025 ve 2026 karışık. |
| `2026 FASIL NOTLARI/Fasıl N.xls` | Bölüm ve fasıl hukuki notları | Serbest metin, oran yok |
| `açıklamalar.xls` | Cetvelin "Açıklamalar" sayfası: 12 haneli kod yapısı ve 4. sütunun (474) uygulanmadığı beyanı | Metin |
| `içindekiler.xls`, `ölçü birimleri.xls`, `Kısaltmalar.xls`, `yorum kuralları.xls` | İçindekiler, ölçü birimi ve kısaltmalar, Genel Yorum Kuralları | Metin |
| `Chapters.csv`, `Sections.csv`, `TariffFormatted.xlsx` | Fasıl (99) ve bölüm (21) başlıkları | `Id;Title` (+ `Title_Lower`) |

- **12 haneli kod yapısı (açıklamalar.xls):** ilk 6 rakam HS, 7-8 AB Kombine Nomanklatür, 9-10 "milli alt açılım" (farklı vergi uygulamaları için açılan pozisyon), 11-12 istatistik kodu.
- **Tavizli/AB-EFTA sayfaları:** 21 dosyada (örn. 02, 08, 29, 68, 70, 71, 73, 74, 81, 84, 85, 87-91, 93, 95-97, 99) `Sheet1` ikinci sayfası "Kanuni / Tavizli / AB-EFTA" sütunları taşıyor ve **eski tarih/ad biçimli** görünüyor (tanım metinleri `Sayfa1`'den farklı). Ölçüm: 85 ve diğer iki-sayfalı fasıllarda `Tavizli` değeri II-sanayi `DÜ` sütunuyla 1.118/1.159 satırda aynı, 41 satırda farklı (örn. 7301, 7302, 7305 pozisyonları: tavizli 1,2-3,0, listede DÜ 0). **(yorum)** Bu sayfalar güvenilir bir ikinci kaynak değil; eski sürümden kalma olabilir. `Sayfa1`'deki 474 haddi ise DÜ ile hiç örtüşmüyor (85. fasılda 0/766).

### 2.3 Diğer

| Dosya | İçerik |
|---|---|
| `btb_full_data.json` | **Bağlayıcı Tarife Bilgisi (BTB)** kayıtları, 200 adet: `refNo`, `gtip` (12 hane, ham dize), `description`, `validFrom` (gg/aa/yyyy, hepsi 2025), `details.reasoning`, `details.info`. **Oran/vergi alanı yok**; yalnızca sınıflandırma kararı. Oran hesabı için kullanılamaz. |
| `Vocab.txt` | 3 satırlık TR:EN sözlük (tebliğ/communique, mevzuat-yönetmelik/regulations, duyuru/announcement); oranla ilgisi yok. |
| `Related_Tariff_Informations/` | Boş dizin. |
| `tariff_tree.json` | Karşılaştırma için okundu (aşağıda). |

## 3. Eşleştirme anahtarı (GTİP)

**Hedef:** 12 haneli GTİP (tarife ağacındaki `code`, 12 rakamlık dize, örn. `010121000000`).

### Biçim çeşitliliği (olgu)

| Biçim | Nerede | Not |
|---|---|---|
| 12 hane, düz dize (`850110100000`) | Çoğu satır | Doğrudan eşleşir |
| 12 hane, noktalı (`8501.10.10.00.00`) | Her listede bir kısmı (I'de 52, II-tarım'da 2, II-sanayi'de toplam 972 (86-89 dosyasında hepsi), III'te 5, IV'te 13, VII'de 57) | Noktalar ve boşluk silinince eşleşir |
| **11 hane (baştaki `0` düşmüş)** | I (985), II-tarım (23), III (16), IV (470), VII (16) | 1-9. fasıllar; sayı olarak saklanmış gibi baştaki sıfır kaybolmuş. `zfill(12)` gerekli |
| Boşluk/NBSP/satır sonu içeren hücre | V (`\xa0` önekli), VII (sonda boşluk) | Normalize edilmeli |
| 8 hane + "Kayıt No" (V) | V sayılı liste | `1516.20.10` + `00`; **Kayıt No tarife alt kodu değil** (10 haneli eşleşme yalnızca 111 satırda tutuyor) |
| 4-10 hane, virgüllü çoklu kod (VI) | VI sayılı liste | `3926.90, 4016.99`, `7413.00` vb. |

### Kapsama ölçümü (tarife ağacı 15.688 `GTIP` düğümü; 15.640'ı yaprak)

- **Not:** issue'daki "15.688 yaprak" sayısı `GTIP` düğümü sayısıdır; bunlardan **48'i `is_leaf=false`**. Gerçek 12 haneli yaprak 15.640.
- I + II-tarım + II-sanayi + III + IV listelerinin birleşimi (15.749 benzersiz kod) yaprakların **15.637'sini** (%99,98) birebir kapsar. Kalan 3 yaprak (`8414401000 11/12/19`) için 10 haneli koda `00` eklenerek (`841440100000`) kural genişletilince **15.640/15.640** kapsanır.
- Listeler arası çakışma **0**: bir GTİP yalnızca bir listede geçiyor. Liste seçimi fasıldan değil, kodun hangi listede bulunduğundan yapılabilir.
- Listede olup ağaçta **yaprak olarak bulunmayan 112 kod:** 48'i ağaçta `is_leaf=false` düğüm (alt düğümleri 1-4 çocuklu; üst koda oran verilmiş), 64'ü ağaçta **hiç yok**: 24. faslın tamamı (ağaçta 24. fasılda GTİP yok; listelerde 37 kod) ve 97. fasılda 27 kod. Bu ağaç eksikliği/yapı sorunu (24. fasıl tütün) ayrı bir kontrol gerektirir.
- Tarife ağacında 2.028 adet 10 haneli önek birden çok yaprak içeriyor (11.366 önekten): oranlar 10 haneli (milli alt açılım) düzeyde tanımlı, son 2 hane istatistik kodu. Listelerde `00` ile biten kod payı 9.408/15.749. **(yorum)** Güvenli kural: önce 12 haneli birebir eşleşme, bulunamazsa 10 hane + `00`.
- TGTC pozisyon kodları (Sayfa1) ile liste kodları aynı 12 haneli sistemde; TGTC'de ağaçta bulunmayan çok sayıda kod çıktı (ham sayı 3.660, eski sayfalar dahil olduğu için güvenilir değil).

### Anahtar olarak GTİP'in yetmediği listeler

- **V sayılı liste:** anahtar 8 haneli GTP + eşya tanımı (metin) + Kayıt No; yalnızca tanımı sağlayan ürünler için GV düşürülmüş (dipnot `*`: "bu GTP'lerde sadece eşya tanımında belirtilen ürünler için"). Bir 12 haneli GTİP'e **otomatik** bağlanamaz.
- **VI sayılı liste:** 4/6/8 haneli grup kodları + nihai kullanım şartı; yalnızca sivil hava taşıtlarında kullanılmak kaydıyla.
- **VII sayılı liste:** 12 haneli kod var, ama oran "nihai ürün" şartına bağlı ve 9 kod mükerrer (aynı GTİP için birden fazla nihai ürün).

## 4. Çıkarılabilir oranlar ve çıkarılamayanlar

### 4.1 Güvenle çıkarılabilir (olgu)

| Veri | Kaynak | Güven | Not |
|---|---|---|---|
| Genel (üçüncü ülke) GV, `DÜ` sütunu | I, II-tarım, III, IV: `DÜ`; II-sanayi: sütun 7 | Yüksek (yapı sabit, hücreler sayı) | Uyarı: dipnotlu satırlarda geçersiz kılınabilir (aşağı) |
| Menşe grubu GV sütunları (AB/BK, GÜR, G.KORE, MLZ, SNG, KOS, VNZ, BAE, TPS-OIC, D-8, B-HER, EFTA, F.ADA, İRAN, Katar) | Aynı listeler | Yüksek (hücre düzeyinde) | Grup-ülke eşlemesi `Kısaltmalar` belgesinde; "1" grubunun ülke listesi belgede `Tunus,` ile (sonda virgül) bitiyor (hücre 389 karakter, tam metin kontrol edildi; kaynakta liste eksik/yarım kalmış olabilir) |
| GTS (GSP) sütunları EAGÜ/ÖTDÜ/GYÜ | II-sanayi 4-6, II-tarım, III | Orta | Ülke -> grup eşlemesi `EK-1.xlsx` (üç tablo, "hariç sektörler" kısıtıyla) |
| "Temiz" satırlar (GV hücreleri sayı, dipnot yok) | I: 1.776/2.251; II-sanayi: 11.236/12.468; II-tarım: 157/263; III: 23/198; IV: 54/569; toplam 13.246/15.749 (~%84) | | Geri kalan ~%16 dipnotlu, koşullu veya bileşik hücreli (III ve IV'te neredeyse hepsi dipnotlu) |
| Fasıl/bölüm başlıkları | `Chapters.csv`, `Sections.csv` | Yüksek | |

### 4.2 Koşullu / ayrıştırması zor (olgu + yorum)

- **Dipnot sütunu** (`DİPNOT`): satır başına bir veya birden çok dipnot numarası. **Dipnot numaraları fasıl/sayfa başına yeniden başlıyor** (örn. 7. fasılda "(1)" tohumluk ithalatı, 8. fasılda "(1)" Şili'ye DÜ'nün %50'si). Tanımlar sayfa sonunda serbest metin: "X ülkesi için GV %0", "DÜ'deki GV'nin %80'i", "nihai kullanım", "DTÖ üyesi olmayan ülkeler için %15/%20", "yatırım teşvik belgesi", tarihli kurallar. Bunlar **yapılandırılmamış metin**; makine okunur bir kural biçimi yok.
- **Çoklu dipnot Excel tarafından ondalığa çevrilmiş:** `1,2` -> `1.2`, `2,8` -> `2.8`, `2,17` -> `2.17` (I: 27 farklı değer, III: 39). `1,10` gibi bir değer `1.1` olur ve `1,1` ile karışır. Dipnot ayrıştırması **belirsiz** (yorum: `1.2` büyük olasılıkla "1 ve 2").
- **II-sanayi hücrelerinde gömülü dipnot:** `0(1)`, `3(1)`, `0(1) (2)` vb. ~1.100 hücre; `(a)`/`(b)` dipnotlu (nihai kullanım / sivil hava taşıtı) 559 satır (tüm II-sanayi dipnotlu satırları). Sayı ile birlikte metin.
- **Bileşik / spesifik vergi (metin):** II-sanayi'de ~170 hücre (`4,5 MIN 0,3 EUR Adet MAX 0,8 EUR Adet`, `1,7 EUR/1000 kg/net`, `8 Max2,8 EUR/m2`), II-tarım'da ~60 hücre (`Euro/hl`, `Euro/%vol/hl`, `MIN`). Yüzde (ad valorem) olmayan bileşen var; MVP'de çıkarılamaz.
- **III sayılı liste:** GV sütunları sayı, ancak "tarım payı" bloğu hücreleri `T1`, `T2` (515 hücre) ve `(i)`, `(ii)`, `(iii)` (92 hücre, "DÜ'deki EMY'nin %50/%80'i" türü oran) harf kodu. `T1`/`T2`: `Tablo 2.doc`'tan (T1/T2, EUR/100 kg/net) bakılacak; kod numarası ise **ürün bileşiminden** (süt yağı, süt proteini, nişasta/glikoz, şeker yüzdesi) `Tablo I`'den bulunuyor. GTİP'ten tek başına hesaplanamaz.
- **IV sayılı liste:** GV sütunlarının yanında 11 sütunlu "ek mali yükümlülük (%)" bloğu (sayı). Bu blok GV'den ayrı bir vergi/yükümlülük. Dipnotlar (1)-(14+): "İran için DÜ'nün %50'si" gibi çarpanlar.
- **Ek mali yükümlülük:** I sayılı liste dipnotlarında ABD Doları/ton (7. fasıl), II-sanayi 87. fasıl (taşıt) dipnotlarında "%25 veya asgari 6.000 ABD Doları/adet (yüksek olan)", 71. fasıl BAE için "7480 sayılı CBK" atıfı: oran dosyada değil, başka bir Karar'a atıf.
- **V sayılı liste:** askıya alınan GV (tek oran), ama yalnızca tanımı sağlayan ürünler; 8 haneli.
- **Tarihli koşullar:** bkz. 5. bölüm.

### 4.3 Çıkarılamayan

| Konu | Neden |
|---|---|
| **İGV (ilave gümrük vergisi)** | "İGV" adlı sütun/alan yok. EMY (III ve IV sütunları; I/II dipnotları) İGV'nin yasal karşılığı olabilir, ancak bu bir varsayımdır ve dosyalardan doğrulanamaz. EMY'nin kapsamı da sınırlı (yalnızca III ve IV'te sütun; diğerlerinde seçili GTİP dipnotları). Çıkarılabilen tek ayrı yükümlülük EMY'dir. |
| **KDV** | Dosyalarda yok (oran, istisna, GTİP bazlı sınıf yok). |
| **Damga vergisi (DV)** | Dosyalarda yok; geçen tek "damga" sözcüğü eşya tanımı metinleri. |
| ÖTV, DFİF, gözetim, damping/korunma önlemleri | Dosyalarda yok. |
| GTİP bazlı tarife kontenjanı | Yok. |
| TGTC'deki oran sütunu | Uygulanmayan 474 kanuni hadd; eski `Sheet1` sayfaları güvenilmez. |
| BTB JSON'daki oran | Alan yok. |
| Menşe ülke -> grup eşlemesinin tamamı | `Kısaltmalar` tablosu grup başına ülke listeliyor, ancak "1" grubunun listesi kaynak hücrede sonda virgülle bitiyor (olası eksik kayıt); ülke ISO kodu yok (Türkçe ad). |

## 5. Geçerlilik tarihleri

- **Karar düzeyinde:** dosyalarda Karar numarası, Resmî Gazete tarihi veya genel yürürlük tarihi **yok**. Yalnızca adlar/başlıklar "2026" (`açıklamalar`, `İçindekiler`, VI sayfa adı `VI SAYILI LİSTE 2026`) diyor. Yürürlük tarihi dışarıdan sağlanmalı.
- **Satır düzeyinde yürürlük sütunu yok** (I-IV, VI, VII). Bu nedenle bir oran "bu tarihte geçerli" sorgusu için tarih alanı yok; MVP tek bir 2026 tarife dilimi gibi ele alınabilir **(yorum)**.
- **V sayılı liste:** `GÖZDEN GEÇİRME TARİHİ` sütunu (yaklaşık 2.100 satır; değerler 2026-06-30'dan 2030-12-31'e: 2026-12-31: 392, 2027-12-31: 337, 2028-12-31: 123, 2029-12-31: 890, 2030-12-31: 357 ve birkaç diğer). Dipnot `**` açıklaması: bu tarih askıya almanın devamının inceleneceği tarih; **bitiş tarihi değil** (AB itirazı halinde tarihten önce de listeden çıkabilir). Hücre türleri karışık (çoğu `datetime`, bir hücre `31.12.2030` metni, 3 boş).
- **Dipnotlara gömülü tarihli kurallar** (sayıldıkça bulunanlar; tam liste değil):
  - I sayılı, 7. fasıl: "30 Nisan 2026'ya kadar GV %10" ve "31 Ocak 2027'ye kadar GV %5" (belirli ülkeler hariç).
  - VII sayılı, ilk dipnot: GV "30 Nisan 2026'ya kadar" uygulanır, sonrasında nihai kullanım uygulaması sona erer.
  - II sayılı (50-67), 55. fasıl: "21/09/2026'dan itibaren DTÖ üyesi olmayan ülkeler için GV %20".
- **BTB JSON:** `validFrom` alanı (gg/aa/yyyy), 200 kaydın tümü 2025.
- **TGTC dosya adları:** `... fasıl 2025.xls` (77 dosya) ve `... fasıl 2026.xls` (22 dosya) karışık; hangi fasılların 2026'da değiştiği dosya adından çıkarılabiliyor gibi ama **belirsiz** (yorum).

## 6. Açık sorular (vergi hesaplama modeli ticket'ını etkileyenler)

1. **EMY, İGV mi? (modeli en çok etkileyen soru)** Dosyalarda "İGV" yok; EMY III/IV'te sütun, I/II'de dipnot ve 71./87. fasıllarda ayrı Karar'a atıf olarak var. EMY MVP'deki "İGV" ile aynı yükümlülük mü, yoksa İGV tamamen başka bir kaynak mı? Cevap "GV + İGV + KDV + DV" modelini ve veri kaynağı ihtiyacını belirler. Bu dosyalardan doğrulanamıyor.
2. **Genel oran = DÜ mü?** Sütun tanımı ("DÜ: Diğer Ülkeler") açık; ancak dipnotlarla (örn. "DTÖ üyesi olmayan ülkeler için %15/%20", "İran için DÜ'nün %80'i") DÜ ile uygulanan oran ayrışabiliyor. MVP'de dipnotlar yok sayılacak mı, yoksa dipnotlu satırlar "hesaplanamaz/uyarı" mı işaretlenecek? (Satırların ~%16'sı dipnotlu veya bileşik hücreli; III ve IV'te neredeyse tümü.)
3. **Menşe grubu seçimi:** UI'da kullanıcı ülke mi, sütun grubu mu seçecek? Sütun grubu (AB/BK, G.KORE, ...) seçimliyse GTS ülkeleri (EAGÜ/ÖTDÜ/GYÜ) için `EK-1` ülke eşlemesi ve "hariç sektör" kısıtı gerek; "1" grubunun ülke listesi kaynakta sonda virgülle bitiyor (olası eksik kayıt).
4. **Ülke-grup sütun adlarının liste bazında farkı:** I'de "AB, BK" ve "D-8", IV'te "EFTA/B-HER/F.ADA" ayrı sütun, III'te "AB, BK, B-HER, EFTA, F.ADA" tek sütun, II-sanayi'de yalnızca rakam. Ortak bir menşe sözlüğü ve liste başına sütun->grup eşleme tablosu gerekiyor.
5. **Ek mali yükümlülük (EMY) ve tarım payı modele girecek mi?** III (tarım payı, EUR/100 kg; bileşim bilgisi gerekir) ve IV (EMY %) listeleri bunu taşıyor. MVP "GV + İGV + KDV + DV" tanımında EMY yok; girdi olarak ürün bileşimi/miktar (kg, adet) de gerektiriyor.
6. **KDV ve DV (ve İGV, soru 1'e göre) verisi nereden gelecek?** Bu dosyalarda KDV/DV yok. Ayrı kaynak (başka karar listesi, GTİP bazlı KDV sınıfı, DV oranı) belirlenmeli.
7. **Bileşik/spesifik GV:** ~230 hücre (EUR/adet, EUR/hl, MIN/MAX); MVP'de dışarıda mı tutulacak? Miktar ve CIF dışı girdi gerektirir.
8. **Nihai kullanım/askıya alma (V, VI, VII, (a)/(b) dipnotları):** Kullanıcı beyanına dayalı koşullar; MVP'de "indirim uygulanabilir" uyarısı olarak mı sunulacak?
9. **Tarihli koşullar ve hesaplama tarihi:** Hesaplama tarihi parametre mi? Dipnotlardaki tarihli kurallar (30.04.2026, 31.01.2027, 21.09.2026) ve V listesi gözden geçirme tarihleri nasıl ele alınacak? Karar yürürlük tarihi dışarıdan sağlanmalı.
10. **Ağaç eşleşmesi:** 24. fasıl ağaçta hiç yok (listelerde 37 kod), 97. fasılda 27 kod eksik, 48 GTİP düğümü yaprak değil. Bu, vergi tablosu yüklemeden önce ağaç düzeltmesi mi, yoksa yaprak olmayan düğüme oran bağlama kuralı mı gerektiriyor?
11. **Dipnot dönüşüm hatası:** `1.2` gibi ondalığa çevrilmiş dipnotlar kaynaktan düzeltilmeden güvenle ayrıştırılamaz; dipnot başvuruları metinle eşleşmeden kullanılmamalı (yeni ETL gerekir).
12. **EK-2/EK-3/EK-4'ün rolü:** ürün grubu etiketleri (H/HO, "Ürün Grubu 23") GTS sütun değerlerinin zaten içine işlenmiş mi, yoksa ek bir kural mı? Dosyalardan çıkarılamıyor; EK-4 GTİP değil fasıl düzeyinde.

## 7. Bu araştırmanın sınırları

- `Tablo 2.doc` ikili Word dosyası olarak ayrıştırılamadı; yalnızca metin dizeleri (`strings`) üzerinden yapı (kod numarası + iki sütun) teyit edildi; değerlerin doğruluğu denetlenmedi.
- Issue #2 gövdesi okunmadı; soru koordinatörün özetinden alındı.
- `TGTC` ikinci sayfalarının (`Sheet1`) kaynağı belirsiz (yukarıdaki yorum).
- Hiçbir oran kaynak Resmî Gazete metniyle çapraz doğrulanmadı; yalnızca dosyalar arası ve ağaçla tutarlılık ölçüldü.
