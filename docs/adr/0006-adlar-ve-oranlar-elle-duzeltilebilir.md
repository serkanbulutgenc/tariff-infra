# Eşya adları ve oranlar da panelden düzeltilebilir

[0001](0001-cetvel-surumu-yil-basina.md) ve [0005](0005-yayinlanmis-surumde-duzeltilebilir-alanlar.md) yayınlanmış sürümde eşya adlarını ve oranları salt okunur bırakır. Oranlar ve bilgiler yıl içinde değişebildiği, import ise yayınlanmış sürüme ağaç ve oran yazamadığı için bu kural kaldırılır: Yönetici, Geçerli Sürüm ve Taslak Sürüm'de eşya adlarını (Bölüm adları dahil), Menşe Grubu başına GV ve EMY oranlarını ve 0005'teki üç alanı panelden düzeltebilir. Kodlar, ağaç yapısı, Menşe Grubu sözlüğü ve Gruplama Satırları salt okunur kalır.

## Considered Options

- **Yalnızca 0005'teki üç alan:** Daha güvenli, ama yıl içi bir oran değişikliği yıl sonuna kadar yanlış hesap göstertir.
- **Kod ekleme, silme ve numara değiştirme de:** Ağacı, Favorileri ve Listeleri etkiler; ayrıca tasarlanacak.

## Consequences

- Kaydedilen oran deneme çalıştırması olmadan hesaplamayı değiştirir. Bu yüzden Geçerli Sürüm'de ad ya da oran kaydetmek, yayınlamadaki gibi doğrulayıcı uygulama kodu ister ([0003](0003-yonetici-icin-totp.md)).
- Her Elle Düzeltme, eski ve yeni değeriyle Düzeltme Kaydı bırakır. Tek tıkla geri alma yoktur; eski değer yeniden yazılır.
- Aynı Taslak Sürüm'e yeniden import Elle Düzeltme'yi ezmez; deneme çalıştırması farkları listeler.
- Yeni yılın sürümü adları ve oranları yalnızca yeni dosyalardan alır; Açıklama 0005'teki gibi taşınır.
- Önceki sürüme dönmek, o sürümün adlarını ve oranlarını da geri getirir; başka bir sürümde yapılan düzeltmeler ona taşınmaz.
- `DÜ` (Diğer Ülkeler) oranı her GTİP'te zorunlu olduğu için değiştirilebilir ama kaldırılamaz.
- Geçerli Sürüm artık kaynak dosyalarla birebir aynı olmayabilir.
