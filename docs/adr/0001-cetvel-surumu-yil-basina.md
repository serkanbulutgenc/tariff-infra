# Tarife her yıl ayrı bir Cetvel Sürümü olarak tutulur

Tarife Cetveli ve oranlar yıl başında topluca yenilenir; yıl içinde düğümler değişmez. Bu yüzden her yıl, kendi Tarife Ağacı ve oranlarıyla bağımsız bir Cetvel Sürümü olarak saklanır ve eski sürümler salt okunur kalır. Tek bir canlı ağaç üzerinde geçerlilik başlangıç/bitiş tarihi tutmak yerine bu seçildi: sorgular, yıllık import ve geri alma (önceki sürümü yeniden Geçerli yapmak) basit kalır.

## Considered Options

- **Tek canlı ağaç + düğüm başına geçerlilik tarihi:** Yıllar arası değişiklik izi doğal olur, ama her sorguya tarih koşulu girer, oranlar da tarihli olmak zorunda kalır ve yıllık import'un geri alınması karmaşıklaşır.

## Consequences

- Yıllar arası karşılaştırma yalnızca Kodlu Düğümler üzerinden yapılır; kodsuz Gruplama Satırları sürümler arasında eşleştirilmez.
- Depolama sürüm sayısıyla büyür (yılda yaklaşık 24 bin düğüm), MVP ölçeğinde önemsiz.
