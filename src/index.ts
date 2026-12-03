// @restomenum/plugin-sdk — public API.
export {
  BASES, PANEL_ORIGINS, PANEL_FRAME_ANCESTORS, PANEL_FRAME_ANCESTORS_CSP,
  SIGNATURE_TOLERANCE_SEC, resolveBaseUrl, normalizeEnvironment, isPanelOrigin, readPanelOrigin,
} from './config.js';
export type { Environment } from './config.js';

export {
  EVENT_TYPES,
  SCOPES,
  PII_SCOPES,
  CUSTOMER_PII_SCOPES,
  USER_PII_SCOPES,
  LIFECYCLE_TYPES,
  CAPABILITIES,
  MESSAGE_TEMPLATES,
  isMessageTemplateId,
  messageTemplateFields,
  LOCALES,
  DEFAULT_LOCALE,
  LOCALE_LABELS,
  isEventType,
  isLifecycleType,
  isAnyEventType,
  isPiiScope,
  piiClassOf,
  isCapabilityScope,
  capabilityScopeFor,
  isLocale,
  resolveLocalized,
} from './catalog.js';
export type { EventType, Scope, LifecycleType, AnyEventType, CapabilityId, MessageTemplateId, Locale, LocalizedText, PiiClass } from './catalog.js';
export { capabilityResponse, parseCapabilityRequest } from './models/capability.js';
export type {
  CapabilityError, CapabilityInvokeResult, CapabilityStatusResult, CapabilityStatusReport,
  CapabilityRequest, CapabilityResponse,
} from './models/capability.js';
export { CAPABILITY_ERRORS, capabilityErrorPrefix, capabilityErrorCode } from './models/capabilityErrors.js';
export type { CapabilityErrorCode } from './models/capabilityErrors.js';
export type {
  StaffRole, NotifyStaffTarget, NotifyStaffInput, NotifyStaffStatus, NotifyStaffResult, NotifyStaffPayload,
} from './models/notify.js';
export type {
  InvoiceCurrency, InvoiceAmount, InvoiceItem, InvoiceTarget, InvoiceIssueInput,
  InvoiceIssueStatus, InvoiceIssueResult, InvoiceStatus, InvoiceStatusReport,
  InvoiceIssuePayload, InvoiceStatusEventData,
} from './models/invoice.js';

export { RestomenumError, SignatureError, WebhookPayloadError, SessionError, OAuthError, ApiError, isSaleOperationLocked } from './errors.js';
export type { ApiErrorDetails } from './errors.js';

export { verifyWebhookSignature, signPayload } from './signature.js';
export type { VerifyOptions } from './signature.js';

export { verifySessionToken } from './sessionToken.js';
export type { SessionTokenClaims, VerifySessionOptions } from './sessionToken.js';

export { exchangeCode } from './oauth.js';
export type { InstallCredentials, ExchangeOptions } from './oauth.js';

export { RestomenumClient } from './client/RestomenumClient.js';
export type { ClientOptions, ListResult, CapabilityInvoke, CapabilityReportStatus } from './client/RestomenumClient.js';

export { verifyAndParseWebhook, expressWebhook, verifyAndParseCapability } from './webhook/handler.js';
export type { WebhookVerifyOptions } from './webhook/handler.js';

export { parseEnvelope } from './models/envelope.js';
export type { WebhookEnvelope, KnownWebhookEnvelope, AnyWebhookEnvelope } from './models/envelope.js';
// Satış sırası (zarftaki sequence + sequenceScope) — bayat snapshot'ı tanıma kararı (saf).
export {
  TERMINAL_SALE_EVENTS, REOPEN_SALE_EVENTS,
  isTerminalSaleEvent, isReopenSaleEvent, isSaleSequenceEvent,
  sequenceVerdict, advanceSequenceCursor, sequenceKey,
} from './sequence.js';
export type { SequencedEnvelope, SaleSequenceCursor, SequenceVerdict, TerminalSaleEvent, ReopenSaleEvent } from './sequence.js';
// Tutarlar (tamsayı minor unit) — `amounts` bloğu + karışık KDV kovaları.
export type { LineAmounts, VatBucket, AmountLine } from './models/amounts.js';
export { minorToDecimal, parseLineAmounts, lineAmountsBalanced, sumLineAmounts, vatBreakdown } from './amounts.js';
export type {
  EventPayloadMap,
  EventPayload,
  CustomerEventPayload,
  CustomerOrderAddedPayload,
  CustomerPaymentAddedPayload,
  PurchaseGrantedPayload,
  MessagingStatusPayload,
  InvoiceStatusPayload,
  TerminalEnrolledPayload,
  AppInstalledPayload,
  SubscriptionActivatedPayload,
  CustomerRedactPayload,
  DeliveryDegradedPayload,
  DeliveryRestoredPayload,
  DeliveryDisabledPayload,
  DeliveryThrottledPayload,
  DeliveryExhaustedPayload,
  EmptyPayload,
} from './models/eventPayloads.js';
export { parseDeliveryExhaustedPayload } from './models/eventPayloads.js';
// Test/geliştirme: imzalı, şekli geçerli zarf üretimi (zorunlu alan atlanamaz).
export { buildTestEnvelope, signTestEnvelope } from './testing.js';
export type { BuildEnvelopeOptions, SignedEnvelope } from './testing.js';
export type { Customer, CustomerPage } from './models/customer.js';
/** Sepet satırı — packets/create · tables/create · packets|tables/add-lines ORTAK şeması. */
export type { CartLine, CartOptionInput } from './models/cart.js';
export type { OrderLine, OrderOption, PaymentLine, PaymentWriteLine, PaymentWriteMode, PaymentStatus, PaymentAttemptState, PaymentStatusInput, PaymentStatusResult,
  ConnectorCodeResult, Connector, ConnectorStatus, RevokeConnectorInput, ConnectorRevokeResult, Packet, PacketCustomer, PacketSummary, PacketCreateResult, PacketUpdateResult, PacketPaymentsResult, CreatePacketCustomer, CreatePacketInput, UpdatePacketPaymentsInput } from './models/packet.js';
/** Satışın tüketim biçimi — `dine_in` | `takeaway` | `delivery` (masa hesaplarında daima `dine_in`). */
export { SALE_TYPES } from './models/packet.js';
export type { SaleType } from './models/packet.js';
export type { Table, TableSummary, FloorPlanTable, FloorPlanSection, CreateTableLine, CreateTableInput, UpdateTablePaymentsInput, UpdateTableInput, TableCreateResult, TableUpdateResult, TablePaymentsResult } from './models/table.js';
export { parseTableUpdateResult } from './models/table.js';
// Satır uçları (paket = masa): add-lines · set-line-quantity · remove-lines.
export { SALE_LINE_ERROR_CODES, isSaleLineErrorCode, parseSaleLineResult } from './models/saleLineOps.js';
export type { SaleLineErrorCode, SaleLineWriteBase, AddLinesInput, SetLineQuantityInput, RemoveLinesInput, SaleLineSummary, SaleLineResult } from './models/saleLineOps.js';
// Satış kilidi: tables|packets/lock · unlock + sale.unlocked olayı + 409 sale_operation_locked.
export {
  SALE_LOCK_OPERATIONS, SALE_LOCK_ERROR_CODES, SALE_OPERATION_LOCKED,
  isSaleLockOperation, parseSaleLock, parseSaleLockResult, parseSaleOperationLockInfo, withMappedSaleLock,
} from './models/saleLock/saleLock.js';
export type {
  SaleLockOperation, SaleLockErrorCode, SaleLockInputBase, SaleLockOperationsInput, SaleUnlockOperationsInput,
  TableLockInput, TableUnlockInput, PacketLockInput, PacketUnlockInput, SaleLock, SaleLockResult, SaleOperationLockInfo,
} from './models/saleLock/saleLock.js';
export { parseSaleUnlockedPayload } from './models/saleLock/saleUnlocked.js';
export type { SaleUnlockedPayload, SaleUnlockedBy } from './models/saleLock/saleUnlocked.js';
// Kuru çalıştırma (packets/validate · tables/validate).
export { VALIDATION_FINDING_CODES, parseValidationResult } from './models/validation.js';
export type { ValidationFindingCode, ValidationFinding, ValidationResult } from './models/validation.js';
// Hesap yaşam döngüsü (table|packet .updated/.reopened/.deleted) — zarftaki `actor` + gövde tipleri.
export { ACTOR_TYPES, ACTOR_ROLES, CHANGED_REASONS, DELETE_REASONS, MOVED_TO_TYPES, DELETE_REASON_TARGETS, CLOSE_ABORT_REASONS, PACKET_STATUSES, ACCOUNT_LIFECYCLE_EVENTS, isAccountLifecycleEvent, isOwnEcho, accountKey } from './models/event.js';
export type { Actor, ActorType, ActorRole, Origin, ChangedReason, DeleteReason, MovedToType, MovedTo, ReopenedFrom, CancelledLine, TableUpdatedPayload, TableReopenedPayload, TableDeletedPayload, PacketUpdatedPayload, PacketReopenedPayload, PacketDeletedPayload, ClosedSaleDeletedPayload, TableCloseAbortedPayload, PacketCloseAbortedPayload, CloseAbortReason, PacketStatusChangedPayload, PacketStatus, AccountLifecyclePayload, AccountLifecycleEvent } from './models/event.js';
// Satır düzeyi delta (`*.updated` → `data.lineChanges`) — canlı; alan yalnız satır değişiminde konur.
export { LINE_CHANGE_OPS, isKnownLineChangeOp, shouldReverse } from './models/lineChange.js';
export type {
  LineChange, LineChangeOp, KnownLineChangeOp, RemoveReason, LineMovedFrom, LineMovedTo,
  LineChangeCreated, LineChangeUpdated, LineChangeCancelled, LineChangeRemoved,
} from './models/lineChange.js';
export type { CreateProductInput, Product, ProductChoice, ProductChoiceInput, ProductLanguage, ProductOption, ProductOptionInput, UpdateProductInput } from './models/product.js';
export { parseProduct } from './models/product.js';
// Ürün ve kategori görseli ({products|categories}/set-image · remove-image).
export { parseCatalogImageResult } from './models/catalogImages/catalogImage.js';
export type { SetCatalogImageInput, RemoveCatalogImageInput, CatalogImageResult } from './models/catalogImages/catalogImage.js';
export { parseCatalogVisibilityResult } from './models/catalogVisibility/catalogVisibility.js';
export type { SetCatalogVisibilityInput, CatalogVisibilityResult } from './models/catalogVisibility/catalogVisibility.js';
// Ürün çevirisi (products/update-translations).
export { TRANSLATION_LANGUAGES, isTranslationLanguageKey } from './models/translations/languages.js';
export type { TranslationLanguageKey } from './models/translations/languages.js';
export { parseUpdateProductTranslationsResult } from './models/translations/productTranslations.js';
export type {
  ProductTranslation, ProductTranslationInput, UpdateProductTranslationsInput, UpdateProductTranslationsResult,
} from './models/translations/productTranslations.js';
export type { Category } from './models/category.js';
export type { PaymentMethod } from './models/paymentMethod.js';
export type { Ingredient } from './models/ingredient.js';
export type { User } from './models/user.js';
export type { Purchase, PurchaseStatus, PurchaseType, CreatePurchaseInput, CreatePurchaseResult } from './models/purchase.js';
export type { DeleteResult, LineMetadataInput, LineMetadataItem } from './models/common.js';
export { actionResponse } from './models/action.js';
export type { ActionRequest, ActionResponse, ActionLevel, ActionDisplay } from './models/action.js';
export type { RequestActor } from './models/identity/requestActor.js';
export {
  gateResponse, receiptExtra, requiredScopeForReceiptExtraKey,
  RECEIPT_EXTRA_LIMITS, RECEIPT_EXTRA_OWNED_NAMESPACES,
} from './models/hook.js';
export type {
  GateDecision, GateResponse, GateRequest, GatePaymentLine, TableCloseData,
  ReceiptExtra, ReceiptExtraType,
} from './models/hook.js';
export { fiscalResponse, fiscalSaleKey } from './models/fiscal.js';
export type {
  FiscalDeInput, FiscalDeResult, FiscalDeStatus, FiscalDePayload, FiscalDeProviderResponse,
  FiscalSaleRef, FiscalSaleType,
  FiscalVatAmount, FiscalPaymentAmount, FiscalPaymentType, FiscalReceiptType,
} from './models/fiscal.js';
export { resolveRecipientPhone } from './models/messaging.js';
export type {
  MessagingTarget, MessagingChannel, MessagingSendInput, MessagingTemplateRef, MessagingStatus, MessagingError,
  MessagingSendResult, MessagingSendPayload, MessagingCapabilityRequest, MessagingCapabilityResponse,
  MessagingDeliveryStatus, MessagingStatusReport, MessagingStatusReportResult, MessagingStatusEventData,
  RecipientResolverClient,
} from './models/messaging.js';
export { TERMINAL_CAPABILITIES, MAPPABLE_OPS, isTerminalCapability, isMappableOp, parseTerminal, parseTerminalList, parseDeclaredCapabilities, parseTerminalEnrolledPayload, parseTerminalSetupResult } from './models/terminal.js';
export type { Terminal, TerminalCapability, MappableOp, TerminalMethod, TerminalMethodInput, DeclareCapabilitiesInput, DeclaredCapabilities, SetupTerminalInput, TerminalSetupSummary, TerminalSetupResult } from './models/terminal.js';
