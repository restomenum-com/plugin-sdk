// Satır işlemleri hata modeli: sonucu belirsiz hatayı ayırt etme + platform hatasını kullanıcı mesajına çevirme.
// Ham teknik metin kullanıcıya gösterilmez (cause'da kalır).
import { ApiError } from '@restomenum/plugin-sdk';

/** Eklentinin kendi tarafında dallanacağı sonuç türü. */
export class LineOperationError extends Error {
  /**
   * @param {'closed'|'forbidden'|'conflict'|'keyReused'|'notEditable'|'invalid'|'rateLimited'|'quota'|'unreachable'|'rejected'} reason
   * @param {string} userMessage Kullanıcıya gösterilecek, ne yapılacağını söyleyen metin
   * @param {unknown} cause Asıl hata (kayda yazılır)
   * @param {{method:string, body:object}} [pending] Yalnız 'unreachable': AYNI anahtarla yeniden gönderilecek istek
   * @param {{resume: () => Promise<object>}} [operation] Yalnız 'unreachable': yarım kalan işlemin tamamı (kalan adımlar dahil)
   */
  constructor(reason, userMessage, cause, pending, operation) {
    super(userMessage, { cause });
    this.name = 'LineOperationError';
    this.reason = reason;
    this.pending = pending;
    this.operation = operation;
  }
}

/**
 * Sonucu belirsiz mi (yazım olmuş da olabilir, olmamış da)? Ağ hatası, zaman aşımı, 5xx ve
 * okunamayan 2xx gövdesi (SDK 4.1.0+ `errorCode: 'invalid_response_body'`; 4.0.0 bunu TypeError verirdi).
 */
export function isUncertain(e) {
  if (e instanceof ApiError) return e.status >= 500 || e.errorCode === 'invalid_response_body';
  return e instanceof TypeError || (e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError'));
}

/** Platform 409 revision_conflict mi (yeniden okuyup YENİ anahtarla bir kez denenebilir)? */
export const isRevisionConflict = (e) => e instanceof ApiError && e.errorCode === 'revision_conflict';

/** Çok adımlı işlemin ortasında hesap kimliği değişti: kalan adım yeni hesaba GÖNDERİLMEZ. */
export function sessionChangedError(kind) {
  const sale = kind === 'table' ? 'Masa' : 'Paket';
  return new LineOperationError(
    'conflict',
    `${sale} hesabı işlem sırasında kapanıp yeniden açıldı; kalan adım yeni hesaba uygulanmadı. Ekranı yenileyip satırın adedini kontrol edin.`,
    new Error('sale session (uuid) changed during a multi-step line operation'),
  );
}

/** Aynı hesapta başka biri satırı ya da hesabı değiştirdi: eski hedef yeni duruma UYGULANMAZ (değişiklik ezilmez). */
export function externalChangeError() {
  return new LineOperationError(
    'conflict',
    'Satır ya da hesap bu arada başka biri tarafından değiştirildi; işlemin kalan kısmı uygulanmadı. Ekranı yenileyip satırın adedini kontrol edin.',
    new Error('sale revision or line quantity changed outside this line operation'),
  );
}

/**
 * Platform hatasını LineOperationError'a çevirir.
 * @param {{pending?: {method:string, body:object}}} [operation] Belirsiz hatada tekrar için taşınır
 */
export function translate(kind, e, operation) {
  const sale = kind === 'table' ? 'Masa' : 'Paket';
  if (isUncertain(e)) {
    return new LineOperationError('unreachable', 'Bağlantı kurulamadı ya da sunucu yanıt vermedi; aynı işlemi tekrar deneyin.', e, operation?.pending, operation);
  }
  if (!(e instanceof ApiError)) return e;
  if (e.status === 404 && (e.errorCode === `${kind}_not_open` || /\.notFound$/.test(e.code ?? ''))) {
    return new LineOperationError('closed', `${sale} kapalı ya da bulunamadı; satır işlemi yapılamaz.`, e);
  }
  if (e.status === 403) {
    return new LineOperationError('forbidden', 'Eklentinin bu hesabı okuma ya da değiştirme izni yok; işletme yöneticisi eklenti izinlerini kontrol etmeli.', e);
  }
  // Dallanma koda göre: 429 her zaman hız sınırı değildir (internal + errorClass 'quota' da 429 döner).
  if (e.code === 'plugin.rateLimited') {
    return new LineOperationError('rateLimited', 'Çok fazla istek gönderildi; biraz bekleyip tekrar deneyin.', e);
  }
  // Kota hatası hız sınırı değildir: beklemek çözmez, sınıfı korunur (SDK 4.1.0+ errorClass).
  if (e.errorClass === 'quota') {
    return new LineOperationError('quota', 'İşletmenin kullanım kotası doldu; işletme yöneticisi kotayı ya da planı kontrol etmeli.', e);
  }
  switch (e.errorCode) {
    case 'idempotency_key_reused':
      return new LineOperationError('keyReused', 'Bu işlem anahtarı başka bir istekle kullanılmış; yeni anahtar üretin.', e);
    case 'line_quantity_not_editable':
      return new LineOperationError('notEditable', 'Bu satırın adedi azaltılamıyor; satırı çıkarıp yeniden ekleyin.', e);
    case 'revision_conflict':
    case 'session_changed':
      return new LineOperationError('conflict', 'Hesap bu arada değişti; ekranı yenileyip tekrar deneyin.', e);
    case 'validation_failed':
      return new LineOperationError('invalid', 'Adet ya da satır içeriği kurala uymuyor; adedi ve ürünü kontrol edip tekrar deneyin.', e);
    default:
      return new LineOperationError('rejected', 'İşlem reddedildi; satırın ve hesabın durumunu kontrol edin.', e);
  }
}
