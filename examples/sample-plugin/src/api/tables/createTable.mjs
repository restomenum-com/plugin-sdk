// POST /plugin-api/tables/create — Dine-in masayı AÇAR (QR self-order / kiosk girişi). Scope: orders:write.
// SDK: client.tables.create(body) -> { tableId, docNo, docNoDate, total, paid }  (koddan teyitli; total kuver DAHİL, Restomenum hesaplar)
// Gövde (bkz. docs/api/tables-create):
//   { tableId(ZORUNLU — tables/layout'taki masa id'si), personCount?(0..999, kuver),
//     cart?[<=200]{ product(ürün id ≤128), quantity(0.001..9999), options?(≤50 seçenek: { id } | { title } | "ad"; FİYAT BEYAN EDİLEMEZ),
//                   discount?(≥0), note?(≤500), taxRate?(0-100), lineId?, metadata? },
// ⚠️ Satır opsiyonel `taxRate` (0-100) taşıyabilir: verilirse ÜRÜNÜN oranını EZER ve satırda
//    DONDURULUR (yerinde tüketim %19 / götürü %7 ayrımı). Geçersiz değer → 400 (sessizce ürüne
//    DÜŞMEZ). fiscal.de KDV kırılımının (amountsPerVatRate) kaynağı budur.
// ⚠️ HATA SIRASI: ürün yoksa oran kontrolüne bakılmaz; birden çok geçersiz oran TEK mesajda listelenir;
//    ödeme doğrulaması docNo tüketiminden ÖNCE koşar → reddedilen istek FİŞ NUMARASI YAKMAZ.
//     payments?[<=20]{ id(GERÇEK yöntem id'si — payment-methods/list), price(≥0), isDiscount?, title?,
//                      lineId?, metadata? },
//     idempotencyKey?(<=128, ÖNERİLİR) }
// ⚠️ Satır opsiyonel `lineId` + `metadata` taşıyabilir:
//    lineId = KARARLI SATIR KİMLİĞİ — sipariş satırı sonra bu kimlikle hedeflenir (set-line-quantity /
//      remove-lines) ve kimlik hiç değişmez (TSE/fiş zinciri).
//      Biçim 8..64 (SAF RAKAM REDDEDİLİR — "00000001" sekiz karakterdir ama ayırt etmez),
//      alfanümerik başlar, "A-Z a-z 0-9 . _ : -"; `kuver`/`new` REZERVE (400
//      "Invalid lineId: <id>"); aynı istekte tekrar → 400 "Duplicate lineId: <id>"; İPTAL EDİLMİŞ
//      (void) satırın kimliğini yeniden beyan → 409 "lineId belongs to a cancelled line".
//      Gönderilmeyene platform üretir (ödemelerde "pay-" önekli) ve üretilenler beyan edilenlerle
//      ÇAKIŞMAZ. Karışık sepet serbest: kimliksizler yeni kimlik alır, kimlikliler değişmez.
//      🔑 ÖDEME satırlarında ALTIN KURAL: update-payments tam değiştirir → kimliği HER İSTEKTE yeniden
//      beyan et; beyan edilmeyen ödeme satırı "silinmiş" sayılır ve üzerindeki TÜM metadata (BAŞKA
//      eklentilerinki dahil) onunla gider. Kimliği kendi kaydından türet (kiosk-<sessionId>-<lineNo>)
//      ve KENDİ TARAFINDA SAKLA.
//    metadata = OPAK korelasyon alanı (platform yorumlamaz, okumada döner). ŞEKİL BİR DİZİDİR:
//      yazmada [{ key, value }], okumada [{ key, value, by }] — DÜZ MAP GÖNDERME, geriye uyum YOK
//      → 400 "metadata must be an array of {key, value}". `by` yazar damgasını PLATFORM basar
//      (gönderirsen yok sayılır): farklı yazarlar aynı anahtarı kullanabilir, aynı yazar bir
//      anahtarı iki kez yazamaz (400); yalnız KENDİ öğelerini değiştirebilirsin ve okumada
//      kendininkini `by` ile AYIKLA. key: alfanümerik başlar, A-Za-z0-9_-, ≤64. value:
//      string | sonlu number | boolean (iç içe obje/dizi/null → 400
//      "Invalid metadata: <ürün|payments[i]>: <sebep>"). ÜÇ BÜTÇE: yazar başına ≤10 öğe/satır +
//      value ≤256; istek başına ≤20 KB (sepet ve ödeme AYRI); BELGE GENELİ birleşme sonrası
//      ≤100 KB → 400 "Total metadata size after merge … (yours: X, other plugins: Y)" (aşım karşı
//      taraftaysa kendi payload'ını küçültmek çözmez).
//      ⚠️ PII YAZMA: sözleşme yasağıdır ama platform TARAMA YAPMAZ (yanlış pozitif mali kaydı
//      reddederdi) — sorumluluk sende. Görünürlük: her kanalda orders:read YETERLİ, müşteri-PII
//      rızası GEREKMEZ ve alan push gövdelerinden SİLİNMEZ (note/paymentNote/reason rıza kapısında
//      kalır).
// ⚠️ `type` (satışın tüketim biçimi) alanı BU UÇTA YOKTUR: masa zaten dine_in'dir, çelişkili beyan
//    kabul edilmez. Okumada masa hesabı DAİMA "dine_in" döner (türetilir). Paket karşılığı
//    packets/create opsiyonel `type` alır.
// ⚠️ `payments` OPSİYONELDİR: masa AÇILIRKEN tahsilatı da yazar (QR self-order'da müşteri peşin öder).
//    Yazma şekli okuma şeklinden FARKLI: { id, price } (okumada { methodId, title, amount, cash,
//    isDiscount }). Uydurma id → unknown_payment_method, tenantta hiç yöntem yoksa
//    no_payment_methods_configured (ikisi de 400); isDiscount:true satırlar muaf ama title şart.
//    price ≤ 0 satırlar DÜŞER; paid sunucuda toplanır ve paid > total → 400.
//    Göndermezsen masa ödemesiz açılır; sonradan tables/update-payments ile yazarsın.
// ⚠️ tableId UYDURULAMAZ: masa mağazanın salon planında tanımlı + aktif olmalı → bu yüzden eklenti
//    orders:read (layout) scope'una da ihtiyaç duyar. Tanımsız/pasif masa → 400.
// ⚠️ Masa zaten AÇIKSA 409 döner ve mevcut adisyona DOKUNULMAZ → kalem eklemek için tables/add-lines (api.lines.addLines).
// ⚠️ Eklenti masayı KAPATAMAZ (kapanış çekirdek/personel akışında).
export async function createTable(client, tableId, cart = [], { personCount = 0, payments, idempotencyKey } = {}) {
  // Fiyat OTORİTERdir: satır fiyatı Restomenum ürün kaydından okunur; gövdede fiyat yoktur.
  // Kuver tenant ayarından otomatik uygulanır (personCount'a göre); cart boşsa kuver uygulanmaz.
  const body = {
    tableId,
    personCount,
    ...(cart.length ? { cart } : {}),
    ...(payments?.length ? { payments } : {}), // ops: açılışta tahsilat
    ...(idempotencyKey ? { idempotencyKey } : {}),
  };
  const opened = await client.tables.create(body);
  // Dönen total/paid platformun hesabıdır — kendi hesabınla farklıysa PLATFORMUNKİ geçerli.
  // docNo = tenant'ın işletme-günü fiş no'su. Detay için client.tables.get(opened.tableId).
  return opened;
}

// Tipik QR self-order akışı: layout'tan masa id'si al → masayı aç → sonraki siparişleri tables/add-lines ile ekle.
// idempotencyKey'i kendi oturum/sepet kimliğinden türet (kullanıcı iki kez gönderse de tek masa açılır);
// iş hatasında (400/404/409) anahtar serbest kalır → düzeltip AYNI anahtarla tekrar denenebilir.
export async function openTableFromLayout(client, sessionId, cart) {
  const sections = await client.tables.layout();
  // İlk boş/uygun masayı seç — gerçek eklentide masayı QR kodundan/kullanıcı seçiminden çözersin.
  const table = sections.flatMap((s) => s.tables ?? [])[0];
  if (!table) throw new Error('layout: masa yok');
  return createTable(client, table.id, cart, { personCount: 2, idempotencyKey: `self-order-${sessionId}` });
}
