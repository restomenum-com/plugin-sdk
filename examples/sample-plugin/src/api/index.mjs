// Callback API kullanım örnekleri — her uç için bir fonksiyon (bir @restomenum/plugin-sdk RestomenumClient
// örneğiyle çağrılır). Kaynak-bazlı gruplanmış (SDK client yapısını aynalar). Örnek:
//   import { api } from './api/index.mjs';
//   const client = new RestomenumClient({ apiKey, baseUrl });
//   const packet = await api.packets.getPacket(client, packetId);
import { listOpenPackets } from './packets/listOpenPackets.mjs';
import { getPacket } from './packets/getPacket.mjs';
import { createPacket } from './packets/createPacket.mjs';
import { updatePacket } from './packets/updatePacket.mjs';
import { updatePacketPayments } from './packets/updatePacketPayments.mjs';
import { reportPaymentStatus } from './payments/reportPaymentStatus.mjs';
import { issueEnrollmentCode, listOwnConnectors, revokeConnector } from './connectors/manageConnectors.mjs';

import { listOpenTables } from './tables/listOpenTables.mjs';
import { getTable } from './tables/getTable.mjs';
import { getTableLayout } from './tables/getTableLayout.mjs';
import { createTable, openTableFromLayout } from './tables/createTable.mjs';
import { updateTablePayments } from './tables/updateTablePayments.mjs';

// Satır işlemleri — paket ve masa AYNI modül (kind: 'packet' | 'table').
import { addLines, setLineQuantity, removeLines, quantitySteps, retryPending } from './lines/saleLines.mjs';
// Satış kilidi — paket ve masa AYNI modül (kind: 'packet' | 'table'); SDK 4.2.0+ (sale.reopen 4.3.0+).
import { lockAfterDocument, unlockDocument } from './saleLock/saleLock.mjs';

import { listProducts } from './products/listProducts.mjs';
import { getProduct } from './products/getProduct.mjs';
import { createProduct } from './products/createProduct.mjs';
import { updateProduct } from './products/updateProduct.mjs';
import { updateTranslations } from './products/updateTranslations.mjs';
import { deleteProduct } from './products/deleteProduct.mjs';

import { listCategories } from './categories/listCategories.mjs';
import { getCategory } from './categories/getCategory.mjs';
import { createCategory } from './categories/createCategory.mjs';
import { updateCategory } from './categories/updateCategory.mjs';
import { deleteCategory } from './categories/deleteCategory.mjs';

import { listPaymentMethods } from './paymentMethods/listPaymentMethods.mjs';
import { createPaymentMethod } from './paymentMethods/createPaymentMethod.mjs';
import { updatePaymentMethod } from './paymentMethods/updatePaymentMethod.mjs';
import { deletePaymentMethod } from './paymentMethods/deletePaymentMethod.mjs';

import { listIngredients } from './ingredients/listIngredients.mjs';
import { createIngredient } from './ingredients/createIngredient.mjs';
import { updateIngredient } from './ingredients/updateIngredient.mjs';
import { deleteIngredient } from './ingredients/deleteIngredient.mjs';

import { listCustomers } from './customers/listCustomers.mjs';
import { getCustomer } from './customers/getCustomer.mjs';

import { getUsers } from './users/getUsers.mjs';

import { createPurchase } from './purchases/createPurchase.mjs';
import { getPurchase } from './purchases/getPurchase.mjs';
import { listPurchases } from './purchases/listPurchases.mjs';

// Eklentiler-arası yetenekler (capability) — TÜKETİCİ örnekleri. messaging.send kendi tipli yardımcısıyla
// (client.messaging.*); notify.staff + invoice.issue jenerik client.capabilities.invoke ile (bkz. dosya başları).
import { sendMessage, sendTemplate } from './messaging/sendMessage.mjs';
import { reportStatus } from './messaging/reportStatus.mjs';
import { resolvePhone } from './messaging/resolvePhone.mjs';
import { notifyStaff } from './notify/notifyStaff.mjs';
import { issueInvoice } from './invoice/issueInvoice.mjs';
import { signReceipt } from './fiscal/signReceipt.mjs';
import { reportInvoiceStatus } from './invoice/reportInvoiceStatus.mjs';

export const api = {
  packets: { listOpenPackets, getPacket, createPacket, updatePacket, updatePacketPayments },
  payments: { reportPaymentStatus },
  connectors: { issueEnrollmentCode, listOwnConnectors, revokeConnector },
  tables: { listOpenTables, getTable, getTableLayout, createTable, openTableFromLayout, updateTablePayments },
  lines: { addLines, setLineQuantity, removeLines, quantitySteps, retryPending }, // client, 'packet'|'table', id, …
  saleLock: { lockAfterDocument, unlockDocument }, // client, 'packet'|'table', { id, uuid }, documentNo, …
  products: { listProducts, getProduct, createProduct, updateProduct, deleteProduct, updateTranslations },
  categories: { listCategories, getCategory, createCategory, updateCategory, deleteCategory },
  paymentMethods: { listPaymentMethods, createPaymentMethod, updatePaymentMethod, deletePaymentMethod },
  ingredients: { listIngredients, createIngredient, updateIngredient, deleteIngredient },
  customers: { listCustomers, getCustomer },
  users: { getUsers },
  purchases: { createPurchase, getPurchase, listPurchases },
  messaging: { sendMessage, sendTemplate, reportStatus, resolvePhone }, // tüketici (customerId|packetId hedef) + sağlayıcı DLR + tek resolver
  notify: { notifyStaff },                          // notify.staff tüketici (fire-and-forget)
  invoice: { issueInvoice, reportInvoiceStatus },   // invoice.issue tüketici + sağlayıcı async durum raporu
  fiscal: { signReceipt },                          // fiscal.de tüketici (DE/TSE fiş imzalama — SENKRON, mali blok yanıtta)
};
