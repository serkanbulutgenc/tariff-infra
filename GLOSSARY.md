# GTİP Tarife Bilgi Uygulaması

Türk Gümrük Tarife Cetveli'ni (GTİP) ve ilgili vergi bilgilerini sorgulama ve hesaplama alanı. Bu sözlük, ürünün dilini sabitler.

## Language

### Tarife yapısı

**Cetvel Sürümü**:
Bir takvim yılına ait Türk Gümrük Tarife Cetveli'nin bütünü: kendi ağacı ve oranlarıyla birlikte. Yıllar arası değişiklik yeni bir sürümdür; eski sürüm değişmez.
_Avoid_: Versiyon, edition, yıl verisi

**Taslak Sürüm**:
Henüz yayınlanmamış, doğrulaması geçmiş ya da geçmemiş Cetvel Sürümü. Ziyaretçilere görünmez.
_Avoid_: Bekleyen sürüm

**Geçerli Sürüm**:
Ziyaretçilere gösterilen tek Cetvel Sürümü. Aynı anda yalnızca biri vardır.
_Avoid_: Aktif sürüm, canlı sürüm

**Tarife Ağacı**:
Bir Cetvel Sürümü'ndeki Bölüm → Fasıl → Pozisyon → Alt Pozisyon → GTİP hiyerarşisi.
_Avoid_: Tarife listesi, kategori ağacı

**Bölüm**:
Tarife Ağacı'nın en üst düzeyi; Fasılları gruplar (21 bölüm vardır).
_Avoid_: Kategori, section

**Fasıl**:
İki haneli kodla tanımlanan düzey; Pozisyonları gruplar.
_Avoid_: Chapter, bölüm

**Pozisyon**:
Dört haneli kodla tanımlanan düzey.
_Avoid_: Heading, başlık

**Alt Pozisyon**:
Altı haneli kodla tanımlanan düzey.
_Avoid_: Subheading

**GTİP**:
Tarife Ağacı'nın yaprağı olan, on iki haneli kodla tanımlanan eşya kalemi; vergi oranlarının bağlandığı düzey.
_Avoid_: Tarife kodu, HS kodu, gtip numarası (genel anlamda "GTİP kodu" serbesttir)

**Kodlu Düğüm**:
Tarife Ağacı'nda kendi kodu olan düğüm (Bölüm, Fasıl, Pozisyon, Alt Pozisyon, GTİP). Kimliği sürüm ve kodla belirlenir; yıllar arası karşılaştırma yalnızca Kodlu Düğümler üzerinden yapılır.
_Avoid_: Normal düğüm

**Gruplama Satırı**:
Resmî cetvelde kodu olmayan, altındaki kalemleri girintiyle bir araya getiren başlık satırı (örn. "Atlar:", "Diğerleri:"). Sürüme, üst düğümüne ve kardeşleri içindeki sırasına göre tanımlanır; yıllar arasında eşleştirilmez.
_Avoid_: Boş kodlu pozisyon, ara başlık

**Kod**:
Bir Kodlu Düğüm'ü tanımlayan, yalnızca rakamlardan oluşan metin; baştaki sıfırlar anlamlıdır. Noktalı yazım yalnızca gösterim biçimidir.
_Avoid_: Numara, kod numarası
