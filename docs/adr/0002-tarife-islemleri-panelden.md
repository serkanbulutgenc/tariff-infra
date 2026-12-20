# Tarife işlemleri yönetim panelinden de yapılır

MVP'de import yalnızca management command ile yapılıyordu (#3, #11). Yönetici artık panelden dosya yükleyip deneme çalıştırması yapabilir, Taslak Sürüm'e aktarabilir, yayınlayabilir ve önceki sürüme dönebilir; komutlar da kalır. Amaç yıllık işlemin sunucuya SSH gerektirmemesi.

## Consequences

- Ele geçirilen bir Yönetici Hesabı canlı tarife verisini değiştirebilir. Bu yüzden Yönetici girişi doğrulayıcı uygulama kodu ister ve yayınlama kodu yeniden sorar.
- Uzun süren importlar için bir arka plan çalıştırıcısı gerekir.
- Yüklenen kaynak dosyalar herkese açık olmaz.
