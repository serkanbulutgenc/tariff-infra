# Geçerli Sürüm'de bazı kalem bilgileri düzeltilebilir

> Adların ve oranların salt okunur olduğu kuralı [0006](0006-adlar-ve-oranlar-elle-duzeltilebilir.md) ile değişti.

[0001](0001-cetvel-surumu-yil-basina.md) yayınlanmış sürümleri salt okunur kılar. Açıklama, Ölçü Birimi ve Kanuni Vergi Haddi için bu daraltılır: Yönetici bu üç alanı Geçerli Sürüm'de panelden düzeltebilir ve değişiklik ziyaretçilere birkaç dakika içinde görünür. Kaynak dosya import'u da bu üç alanı Geçerli Sürüm'e yazabilir. Ağaç, kodlar, eşya adları ve oranlar salt okunur kalır; Geçerli olmayan yayınlanmış sürümler bütünüyle salt okunurdur. Bu alanlar bilgi amaçlıdır ve hesaplamaya girmez; bir düzeltme için yıllık yeni sürümü beklemek ya da sürümü yeniden yayınlamak anlamsız olurdu.

## Consequences

- Önceki sürüme dönmek, o sürümdeki alan değerlerini de geri getirir; başka bir sürümde yapılan düzeltmeler ona taşınmaz.
- Elle yapılan düzeltme (bir alanı bilerek boşaltmak dahil) import'a üstün gelir ve sonraki yılın Açıklama'sına da taşınır. Elle dokunulmamış bir değeri yeni kaynak dosya değiştirebilir; deneme çalıştırması değişecek değerleri önceden listeler. Bunun için Elle Düzeltme alan başına izlenir.
