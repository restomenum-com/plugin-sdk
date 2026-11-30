// Ödeme terminali + ödeme cihazları — SAĞLAYICI yüzeyi. `packet.ts`'ten ayrıldı (500 satır sınırı);
// tüketiciler eskisi gibi `./packet.js` üzerinden içe aktarır (oradan yeniden dışa verilir).

// ── Ödeme terminali (capability: payment.terminal — SAĞLAYICI yüzeyi) ───────────────────────────
/**
 * Sağlayıcının **GÖNDERDİĞİ** tahsilat olayı — **küçük harf** sağlayıcı sözlüğü.
 *
 * ⚠️ Platformun **DÖNDÜRDÜĞÜ** {@link PaymentAttemptState} ile **AYNI SÖZLÜK DEĞİLDİR** (o BÜYÜK
 * harf ve daha geniştir). Aynı isteğin girdisi ile çıktısı farklı sözlüktedir — kasıtlıdır: biri
 * sağlayıcının bildirdiği OLAY, diğeri platformun defterindeki DURUM.
 */
export type PaymentStatus =
  | 'sent_to_terminal'
  | 'processing'
  | 'approved'
  | 'declined'
  | 'cancelled'
  | 'reversed';

/**
 * Platformun **DÖNDÜRDÜĞÜ** deneme (attempt) durumu — **BÜYÜK HARF**, sağlayıcı sözlüğünden geniş.
 *
 * ⚠️ {@link PaymentStatus} ile karıştırma: `status: "approved"` gönderirsin, `state: "APPROVED"`
 * alırsın. `if (state === 'approved')` yazan kod **hiçbir zaman eşleşmez** ve bunu fark etmek zordur.
 *
 * `UNRESOLVED` da geçerli bir değerdir (belirsizlik çözülemedi) — bekle.
 */
export type PaymentAttemptState =
  | 'DISPATCHING'
  | 'ACCEPTED'
  | 'SENT_TO_TERMINAL'
  | 'PROCESSING'
  | 'APPROVED'
  | 'DECLINED'
  | 'CANCELLED'
  | 'REVERSED'
  | 'UNKNOWN'
  | 'EXPIRED'
  | 'REJECTED'
  | 'FAILED'
  | 'UNRESOLVED';

/** `POST /plugin-api/payments/status` gövdesi → {@link PaymentStatusResult}. */
export interface PaymentStatusInput {
  /** ZORUNLU — komutta gelen ödeme kimliği; uydurulamaz (bilinmeyen/yabancı → 404). */
  paymentId: string;
  /** ZORUNLU — {@link PaymentStatus}. */
  status: PaymentStatus;
  /**
   * `approved` ve `reversed` için **`approvedAmountMinor` ZORUNLUDUR** — tutarsız onaydan ödeme satırı
   * yazılamaz (onaylanan tutar istenenden rutin olarak farklı olur: bahşiş, kısmi onay). İstenen tutarı
   * aşarsa **409 `amountExceedsRequested`**.
   */
  payload?: { approvedAmountMinor?: number; [extra: string]: unknown };
  [extra: string]: unknown;
}

/**
 * `payments/status` yanıtı.
 *
 * ⚠️ **`recorded: false` bir HATA DEĞİLDİR — RETRY ETME.** Bayat ya da sırasız bir durum raporu
 * (ör. `approved`'dan sonra gelen `processing`) demektir: istek işlendi, durum ilerletilmedi.
 * Tekrar göndermek durumu değiştirmez, yalnız kota harcar.
 */
export interface PaymentStatusResult {
  recorded: boolean;
  /**
   * Denemenin **gerçek güncel** durumu — {@link PaymentAttemptState} (**BÜYÜK HARF**, gönderdiğin
   * `status` ile aynı sözlük DEĞİL). `recorded:false` olduğunda bu, olay **uygulanmadan önceki**
   * (yani hâlâ geçerli olan) durumdur → gerçek durumu buradan öğren.
   */
  state: PaymentAttemptState;
  /** `recorded:false` olduğunda neden — gözlenen değer: `"stale"`. */
  reason?: string;
  [extra: string]: unknown;
}

// ── Ödeme cihazları (connectors) — SAĞLAYICI yüzeyi, scope: terminals:read / terminals:write ──
/** `POST /plugin-api/connectors/code` yanıtı — kayıt kodu. */
export interface ConnectorCodeResult {
  /** 10 karakter (`A-Z2-9`, ~50 bit). **TTL 10 dakika ve TEK KULLANIMLIK** — önden üretip saklama. */
  code: string;
  /** Kodun son geçerlilik anı — epoch **milisaniye**. */
  expiresAt: number;
  [extra: string]: unknown;
}

/** Cihaz durumu. ⚠️ `revoke` cihazı SİLMEZ, `disabled` yapar — listede görünmeye devam eder. */
export type ConnectorStatus = 'active' | 'disabled';

/** `GET /plugin-api/connectors/list` öğesi — yalnız BU eklentinin sahip olduğu cihazlar döner. */
export interface Connector {
  id: string;
  /** ⚠️ Listeyi "aktif cihazlar" sanma: iptal edilenler `disabled` olarak listede KALIR. */
  status: ConnectorStatus;
  platform: string;
  version: string;
  /**
   * **Son oturum token'ı verilme zamanı** — telemetri alanı. Yazan tek yol: cihaz oturum token'ı
   * aldığında güncellenir (kayıtta `null` başlar).
   *
   * ⚠️ **CANLILIK SİNYALİ DEĞİLDİR.** `lastSeen !== null` yalnız "bir zaman token almış" demektir;
   * **"şu an bağlı" DEMEK DEĞİLDİR**. Bu çıkarım sahada bir kez yapıldı ve hata ayıklamayı yanlış
   * yere yönlendirdi: alan "bağlı" derken cihaz gerçekte hata alıyordu.
   *
   * ⚠️ `null` da kesin kanıt değil: güncelleme **telemetri** olarak yapılır ve **hatası yutulur**,
   * yani token verilmiş olsa bile alan `null` kalabilir. Yani `null` "muhtemelen hiç bağlanmadı"
   * için güçlü bir ipucudur, **ispat değil**.
   *
   * Cihazın gerçekten çalıştığını **ödemenin kendi sonucundan** öğren, bu alandan değil.
   */
  lastSeen: number | null;
  enrolledAt: number;
  [extra: string]: unknown;
}

/** `POST /plugin-api/connectors/revoke` gövdesi. */
export interface RevokeConnectorInput {
  connectorId: string;
  [extra: string]: unknown;
}

/** `revoke` yanıtı — cihaz silinmez, `disabled` olur. */
export interface ConnectorRevokeResult {
  connectorId: string;
  status: ConnectorStatus;
  [extra: string]: unknown;
}
