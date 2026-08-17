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

export { RestomenumError, SignatureError, SessionError, OAuthError, ApiError } from './errors.js';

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
  AppInstalledPayload,
  SubscriptionActivatedPayload,
  CustomerRedactPayload,
  DeliveryDegradedPayload,
  DeliveryRestoredPayload,
  DeliveryDisabledPayload,
  DeliveryThrottledPayload,
  EmptyPayload,
} from './models/eventPayloads.js';
// Test/geliştirme: imzalı, şekli geçerli zarf üretimi (zorunlu alan atlanamaz).
export { buildTestEnvelope, signTestEnvelope } from './testing.js';
export type { BuildEnvelopeOptions, SignedEnvelope } from './testing.js';
export type { Customer, CustomerPage } from './models/customer.js';
/** Sepet satırı — packets/create · packets/update-orders · tables/create · tables/update-orders ORTAK şeması. */
export type { CartLine, CartOptionInput } from './models/cart.js';
export type { OrderLine, OrderOption, PaymentLine, PaymentWriteLine, Packet, PacketCustomer, PacketSummary, PacketCreateResult, PacketUpdateResult, PacketOrdersResult, PacketPaymentsResult, CreatePacketCustomer, CreatePacketInput, UpdatePacketOrdersInput, UpdatePacketPaymentsInput } from './models/packet.js';
/** Satışın tüketim biçimi — `dine_in` | `takeaway` | `delivery` (masa hesaplarında daima `dine_in`). */
export { SALE_TYPES } from './models/packet.js';
export type { SaleType } from './models/packet.js';
export type { Table, TableSummary, FloorPlanTable, FloorPlanSection, CreateTableLine, CreateTableInput, UpdateTableOrdersInput, UpdateTablePaymentsInput, TableCreateResult, TableOrdersResult, TablePaymentsResult } from './models/table.js';
// Hesap yaşam döngüsü (table|packet .updated/.reopened/.deleted) — zarftaki `actor` + gövde tipleri.
export { ACTOR_TYPES, ACTOR_ROLES, CHANGED_REASONS, DELETE_REASONS, MOVED_TO_TYPES, DELETE_REASON_TARGETS, CLOSE_ABORT_REASONS, PACKET_STATUSES, ACCOUNT_LIFECYCLE_EVENTS, isAccountLifecycleEvent, isOwnEcho, accountKey } from './models/event.js';
export type { Actor, ActorType, ActorRole, Origin, ChangedReason, DeleteReason, MovedToType, MovedTo, ReopenedFrom, CancelledLine, TableUpdatedPayload, TableReopenedPayload, TableDeletedPayload, PacketUpdatedPayload, PacketReopenedPayload, PacketDeletedPayload, ClosedSaleDeletedPayload, TableCloseAbortedPayload, CloseAbortReason, PacketStatusChangedPayload, PacketStatus, AccountLifecyclePayload, AccountLifecycleEvent } from './models/event.js';
// Satır düzeyi delta (`*.updated` → `data.lineChanges`) — canlı; alan yalnız satır değişiminde konur.
export { LINE_CHANGE_OPS, isKnownLineChangeOp } from './models/lineChange.js';
export type {
  LineChange, LineChangeOp, KnownLineChangeOp, RemoveReason, LineMovedFrom, LineMovedTo,
  LineChangeCreated, LineChangeUpdated, LineChangeCancelled, LineChangeRemoved,
} from './models/lineChange.js';
export type { Product, ProductOption, ProductChoice } from './models/product.js';
export type { Category } from './models/category.js';
export type { PaymentMethod } from './models/paymentMethod.js';
export type { Ingredient } from './models/ingredient.js';
export type { User } from './models/user.js';
export type { Purchase, PurchaseStatus, PurchaseType, CreatePurchaseInput, CreatePurchaseResult } from './models/purchase.js';
export type { DeleteResult, LineMetadataInput, LineMetadataItem } from './models/common.js';
export { actionResponse } from './models/action.js';
export type { ActionRequest, ActionResponse, ActionLevel, ActionDisplay } from './models/action.js';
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
