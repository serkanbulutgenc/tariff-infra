# GTİP Tarife Bilgi Uygulaması

Türk Gümrük Tarife Cetveli'ni (GTİP) ve ilgili vergi bilgilerini sorgulama ve hesaplama alanı. Bu sözlük, ürünün dilini sabitler.

## Language

### Tarife yapısı

**Cetvel Sürümü**:
Bir takvim yılına ait Türk Gümrük Tarife Cetveli'nin bütünü: kendi ağacı ve oranlarıyla birlikte. Yıllar arası değişiklik yeni bir sürümdür. Yayınlanmış bir sürümün ağacı ve Kodları değişmez. Geçerli Sürüm'ün eşya adları, GV ve EMY oranları, Açıklama, Ölçü Birimi, Kanuni Vergi Haddi ve Menşe Grubu üyelikleri Elle Düzeltme ile değiştirilebilir; Geçerli olmayan yayınlanmış sürümler salt okunurdur.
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
Tarife Ağacı'nın en üst düzeyi; Fasılları gruplar (21 bölüm vardır). Kodu yoktur; Sürüm içinde Bölüm No ile tanımlanır.
_Avoid_: Kategori, section

**Bölüm No**:
Bir Bölüm'ü Sürüm içinde tanımlayan sıra numarası (1–21). Kod değildir: Bölüm No 10–21, aynı rakamlı Fasıl kodlarıyla karışmaz çünkü ayrı bir kimlik uzayındadır.
_Avoid_: Bölüm kodu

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
Tarife Ağacı'nda kendi kodu olan düğüm (Fasıl, Pozisyon, Alt Pozisyon, GTİP). Kimliği sürüm ve kodla belirlenir; yıllar arası karşılaştırma yalnızca Kodlu Düğümler üzerinden yapılır. Bölüm Kodlu Düğüm değildir.
_Avoid_: Normal düğüm

**Gruplama Satırı**:
Resmî cetvelde kodu olmayan, altındaki kalemleri girintiyle bir araya getiren başlık satırı (örn. "Atlar:", "Diğerleri:"). Sürüme, üst düğümüne ve kardeşleri içindeki sırasına göre tanımlanır; yıllar arasında eşleştirilmez.
_Avoid_: Boş kodlu pozisyon, ara başlık

**Kod**:
Bir Kodlu Düğüm'ü tanımlayan, yalnızca rakamlardan oluşan metin; baştaki sıfırlar anlamlıdır. Noktalı yazım yalnızca gösterim biçimidir.
_Avoid_: Numara, kod numarası

**Bağlayıcı Tarife Bilgisi (BTB)**:
Gümrük ve Ticaret Bakanlığı'nın belirli bir eşyanın tarife sınıflandırmasını belirleyen resmî kararı; BTB numarasıyla tanımlanır (örn. `TR350000260084`) ve bir ya da birden çok GTİP'e atıf yapar. Hiçbir Cetvel Sürümü'ne ait değildir; yalnızca atıf yaptığı tam Kod'un sayfasında gösterilir, üst Kodlarda toplanmaz.
_Avoid_: RTI (yalnızca İngilizce karşılığı olarak anılır), bağlayıcı karar, tarife kararı

**Atıf**:
Bir Açıklama ya da Yazı metninde bir Bölüm'ün ya da Kodlu Düğüm'ün anılması (örn. `33.04`, "Fasıl 39", "XVI. Bölüm"). Site, hedefi Geçerli Sürüm'de bulunan Atıfı kendiliğinden bağlantıya çevirir; metnin kendisi değişmez. Yönetici yanlış eşleşen bir Atıfı bağlantısız bırakabilir.
_Avoid_: Referans, kod linki; BTB'nin bir GTİP'e bağlanması bu anlamda Atıf değildir

### Kalem bilgileri

**Açıklama**:
Bir Bölüm'e ya da Kodlu Düğüm'e ilişkin, eşya adından ayrı, biçimlendirilmiş açıklayıcı metin. Bölüm ve Fasıl'da başlangıç içeriği resmî Bölüm ve Fasıl notlarıdır.
_Avoid_: Eşya adı, eşya tanımı (cetveldeki addır), Yazı

**Ölçü Birimi**:
Bir GTİP'teki eşyanın miktarının ifade edildiği birim (örn. Adet, m2, Çift); kapalı bir listeden gelir. Bir GTİP'in en çok bir Ölçü Birimi vardır. "Birim yok" (cetveldeki `-`) bilinen bir değerdir; henüz doldurulmamış olmakla aynı şey değildir.
_Avoid_: Ölçü limiti, birim

**Kanuni Vergi Haddi**:
Cetvelde bir GTİP için gösterilen, 474 sayılı Kanun'la belirlenmiş yüzde. Bilgi amaçlıdır; uygulanan vergi değildir ve hesaplamaya girmez.
_Avoid_: Gümrük Vergisi, vergi oranı, resmî vergi limiti

**Elle Düzeltme**:
Yönetici'nin bir eşya adını, bir Menşe Grubu'nun GV ya da EMY oranını, bir Ülke'nin Menşe Grubu üyeliğini, Açıklama, Ölçü Birimi ya da Kanuni Vergi Haddi değerini kendisinin belirlemesi (boşaltılabilen alanlarda boşaltmak dahil). Alan başınadır ve aynı Cetvel Sürümü'nde kaynak dosyadan gelen değere üstün gelir. Sonraki yılın sürümüne yalnızca Açıklama'daki Elle Düzeltme taşınır.
_Avoid_: Manuel kayıt, override

**Düzeltme Kaydı**:
Bir Elle Düzeltme'nin kim tarafından, ne zaman yapıldığını ve alanın eski ve yeni değerini gösteren kayıt. Kaynak dosya import'u Düzeltme Kaydı oluşturmaz.
_Avoid_: Geçmiş (Son Ziyaret ile karışır), log, versiyon

### Arama

**Arama**:
Geçerli Sürüm'ün Tarife Ağacı'ndaki Bölüm ve Kodlu Düğümleri Kod ya da eşya adıyla bulma. Gruplama Satırları ve Yazılar sonuç olarak çıkmaz.
_Avoid_: Sorgu, filtreleme

**Öneri**:
Ziyaretçi ya da Üye daha yazarken gösterilen ve seçilince doğrudan ilgili Bölüm'ün ya da Kodlu Düğüm'ün sayfasını açan Arama sonucu. Arama metnini tamamlayan bir ifade değildir.
_Avoid_: Otomatik tamamlama, autocomplete

**Benzer Sonuç**:
Normal eşleşme hiçbir şey bulamadığında, yazım hatası hoş görülerek bulunan ve benzer olduğu belirtilen Arama sonucu. Yalnızca sözcükler için vardır; Kod benzerlikle aranmaz.
_Avoid_: Fuzzy sonuç, tahmin

### Vergiler ve yükümlülükler

**Gümrük Vergisi (GV)**:
Bir GTİP için menşe grubuna göre belirlenen, İthalat Rejimi Kararı listelerinden gelen temel vergi. "Diğer Ülkeler" (`DÜ`) grubunun oranı genel orandır.
_Avoid_: Tarife oranı, duty

**İlave Gümrük Vergisi (İGV)**:
Gümrük Vergisi'ne ek olarak ayrı kararlarla getirilen vergi. Ek Mali Yükümlülük ile aynı şey değildir. Elimizdeki kaynak dosyalarda bulunmaz.
_Avoid_: EMY, ek vergi

**Ek Mali Yükümlülük (EMY)**:
İthalat Rejimi Kararı listelerinde ayrı bir yükümlülük olarak geçen kalem (III ve IV sayılı listelerde sütun, diğerlerinde dipnot). İlave Gümrük Vergisi ile aynı şey değildir.
_Avoid_: İGV, ilave vergi

**KDV**:
Katma değer vergisi. MVP'de GTİP'e bağlı değildir; kullanıcı oranı seçer.
_Avoid_: VAT

**Damga Vergisi (DV)**:
Beyanname başına uygulanan, GTİP'ten bağımsız yükümlülük. MVP hesap toplamına dahil edilmez; yalnızca bilgi notu olarak anılır.
_Avoid_: Stamp tax

**Ülke**:
Eşyanın menşei olabilen ve oran listelerinin ayrıca adlandırabildiği ülke ya da gümrük bölgesi (örn. Faroe Adaları, Kosova); egemen devlet olması gerekmez. Kimliği (kod, ad) yıldan yıla ortaktır; hangi Menşe Grubu'nda yer aldığı Cetvel Sürümü'ne göre belirlenir ve bir Ülke aynı listede birden çok Menşe Grubu'nda olabilir. "AB" ya da "EFTA" Ülke değil, Ülke kümelerinin adıdır.
_Avoid_: Menşe ülkesi, devlet

**Menşe Grubu**:
Aynı gümrük vergisi oranının uygulandığı ülkeler kümesi (örn. "Diğer Ülkeler", "AB/BK"). Her Cetvel Sürümü kendi kapalı Menşe Grubu sözlüğünü taşır; "Diğer Ülkeler" her zaman vardır ve genel orandır.
_Avoid_: Ülke grubu, menşe ülkesi, sütun

### Üyelik

**Ziyaretçi**:
Siteyi kullanan, o an giriş yapmamış kişi. Tarife verisinin tamamını hesapsız okuyabilir.
_Avoid_: Anonim kullanıcı, misafir

**Hesap**:
Bir kişinin e-posta ve parolayla yaptığı kayıt. Kişisel özellikleri (Favoriler, Listeler, Son Ziyaretler) açar; tarife verisine erişimi değiştirmez.
_Avoid_: Profil, kullanıcı kaydı

**Üye**:
Hesabı olan kişi.
_Avoid_: Kullanıcı, user

**Oturum**:
Bir Üye'nin tek bir cihazdaki giriş durumu. Üye aynı anda birden çok cihazda Oturum açabilir.
_Avoid_: Session, giriş

**Favori**:
Bir Üye'nin yıldızladığı tek bir Kodlu Düğüm. Üye'nin Favorileri düz bir kümedir: klasör yoktur, aynı Kod bir kez yer alır. Cetvel Sürümü'ne değil Kod'a bağlıdır; yeni yıl yayınlanınca aynı Kod Geçerli Sürüm'de gösterilir.
_Avoid_: Yer imi, bookmark

**Liste**:
Bir Üye'nin adlandırdığı ve elle sıraladığı Kodlu Düğüm topluluğu; her kaleme kısa bir not eklenebilir. Aynı Kod birden çok Listede bulunabilir. Favori bir Liste değildir.
_Avoid_: Koleksiyon, klasör

**Son Ziyaret**:
Bir Kodlu Düğüm sayfasının yakın zamanda açıldığının kaydı; en yeniden eskiye sıralanır ve aynı Kod yeniden açılınca başa taşınır. Ziyaretçide yalnızca o tarayıcıda, Üye'de Hesap'a bağlı tutulur. Cetvel Sürümü'ne değil Kod'a bağlıdır.
_Avoid_: Geçmiş, history

### Yazılar

**Yazı**:
Sitede yayımlanan bir içerik: elle yazılır ya da resmî bir kaynaktan çekilen başlık ve bağlantıdan başlatılır. Herkese açıktır; sıfır ya da daha çok Kod'a bağlanabilir. Ya yayında değildir ya da yayındadır.
_Avoid_: Duyuru, haber, makale, blog yazısı; yayında olmayan Yazı için "Taslak Sürüm" (o bir Cetvel Sürümü'dür)

**Yönetici**:
Yönetim panelini kullanabilen, personel olarak işaretlenmiş Hesap'ın sahibi.
_Avoid_: Admin, editör, moderatör
