// invoice.issue (Faz 4c) — e-fatura/e-arşiv kesme capability'si.
// Tüketici: client.capabilities.invoke('invoice.issue', input) → InvoiceIssueResult (tip otomatik daralır).
// Sağlayıcı (Paraşüt/GİB entegratörü vb.): actionUrl'e gelen type:"capability" POST'unu
// verifyAndParseCapability<InvoiceIssuePayload> ile işler, GİB'e keser, sonucu ASENKRON invoice.status
// event'iyle raporlar (issued/paid/void/failed).
// Para KURUŞ (integer) — asla ondalık/float. to.customerId opak referans; müşteri PII'sini SAĞLAYICI
// kendi customers:read'iyle çözer (tıpkı messaging'in customerId→telefon çözmesi gibi).
import type { CapabilityInvokeResult, CapabilityStatusReport } from './capability.js';

export type InvoiceCurrency = 'TRY' | 'USD' | 'EUR';

/** Fatura tutarı — total KURUŞ (integer); ondalık YOK. */
export interface InvoiceAmount {
  /**
   * Toplam tutar, KURUŞ cinsinden (ör. 12345 = ₺123,45). Pozitif integer, ≤ Number.MAX_SAFE_INTEGER
   * (9_007_199_254_740_991) — üstü float precision kaybı → runtime `plugin.invoice.invalidAmount` (400).
   */
  total: number;
  /** Para birimi (varsayılan TRY). */
  currency?: InvoiceCurrency;
}

/** Fatura kalemi — unitPrice KURUŞ (integer). */
export interface InvoiceItem {
  /** Kalem açıklaması (≤200 karakter; boş olamaz). Serbest metin — PII gömme (ledger'da saklanmaz, admin denetler). */
  description: string;
  /** Adet (pozitif integer). */
  quantity: number;
  /** Birim fiyat, KURUŞ cinsinden (integer, ≥0, ≤ Number.MAX_SAFE_INTEGER). */
  unitPrice: number;
}

/** Fatura alıcısı — yalnız opak {customerId} referansı; ham müşteri PII (ad/VKN/adres) TAŞINMAZ. */
export interface InvoiceTarget {
  customerId: string;
}

/** client.capabilities.invoke('invoice.issue', …) girdisi. */
export interface InvoiceIssueInput {
  /** Opsiyonel müşteri referansı; sağlayıcı customers:read ile çözer. */
  to?: InvoiceTarget;
  /** ZORUNLU tutar (KURUŞ integer). */
  amount: InvoiceAmount;
  /** Opsiyonel fatura kalemleri (verilirse 1–100 kalem; boş dizi geçersiz). */
  items?: InvoiceItem[];
  /** Opsiyonel dış referans (paket/sipariş no vb., ≤100 karakter). */
  reference?: string;
  /** ZORUNLU — çift fatura koruması (aynı key aynı requestId; mükerrer kesim = mali/yasal risk). */
  idempotencyKey: string;
}

/** Senkron yanıt durumu: accepted (kuyruğa alındı) / issued (anında kesildi) / failed. */
export type InvoiceIssueStatus = 'accepted' | 'issued' | 'failed';
export type InvoiceIssueResult = CapabilityInvokeResult<InvoiceIssueStatus>;

/** Asenkron durum (invoice.status event'i): issued→paid ileri; void/failed terminal. */
export type InvoiceStatus = 'issued' | 'paid' | 'void' | 'failed';
export type InvoiceStatusReport = CapabilityStatusReport<InvoiceStatus>;

/** Sağlayıcının aldığı doğrulanmış fatura isteği (capability payload). */
export interface InvoiceIssuePayload {
  to?: InvoiceTarget;
  amount: Required<Pick<InvoiceAmount, 'total'>> & { currency: InvoiceCurrency };
  items?: InvoiceItem[];
  reference?: string;
}

/** invoice.status event verisi (tüketici alır; PII'siz). */
export interface InvoiceStatusEventData {
  requestId: string;
  status: InvoiceStatus;
  /** Sağlayıcının fatura numarası/kimliği (varsa). */
  providerMessageId?: string;
  error?: { code: string; message?: string };
}
