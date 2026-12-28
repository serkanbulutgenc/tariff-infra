# BTB sürümün dışında yaşar, koda yalnızca rakamlarıyla bağlanır

Bir Bağlayıcı Tarife Bilgisi hiçbir Cetvel Sürümü'ne ait değildir ve sürümler değişse de geçerliliğini korur; `Node` satırları ise her `Edition` için yeniden kurulur. Bu yüzden BTB kendi başına saklanır, BTB numarasıyla tanımlanır ve atıf yaptığı GTİP'ler `Node`'a yabancı anahtar olarak değil, rakamlardan oluşan Kod olarak tutulur. BTB yayının ya da geri dönüşün parçası değildir. Kod sayfası, gösterdiği Kod'u Geçerli Sürüm'de bulup BTB'leri o Kod'a göre arar.

Geçerli Sürüm'de olmayan bir Kod'a atıf yapan BTB saklanır ama Kod yeniden var olana kadar hiçbir yerde gösterilmez; üst ya da benzer bir koda taşınmaz, yakın kod tahmin edilmez.

## Considered Options

- **Sürüm başına yabancı anahtar:** Her BTB her yıl yeni sürümün düğümlerine kopyalanır ya da kodu yeni cetvelde yoksa sahipsiz kalırdı; üstelik günlük eşitleme sürümlerin yayınına bağlanırdı.
