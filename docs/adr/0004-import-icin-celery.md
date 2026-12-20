# Uzun importlar Celery çalıştırıcısında yapılır

MVP'de Redis ve Celery yoktu (#4); Redis üyelikle geldi, Celery kapalı kaldı (#53). Panelden başlatılan tarife importları istek süresine sığmadığı için mevcut Redis üzerinde bir Celery çalıştırıcısı ayrı bir container olarak açılır. Özel bir iş kuyruğu yazmak yerine zaten bağımlılık olan araç seçildi.
