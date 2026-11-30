// Entry — yalnız bootstrap: config yükle, bağımlılıkları kur (DI), route'ları bağla, server'ı başlat.
// İş mantığı YOK; protokol primitifleri (imza, OAuth exchange, Callback API) @restomenum/plugin-sdk'tan gelir.
import { config, assertConfig } from './config.mjs';
import { InstallStore } from './store/InstallStore.mjs';
import { SeenEventStore } from './store/SeenEventStore.mjs';
import { SaleSequenceStore } from './store/SaleSequenceStore.mjs';
import { SentMessageStore } from './store/SentMessageStore.mjs';
import { createServer } from './server.mjs';
import { makeConnectRoute } from './routes/connectRoute.mjs';
import { makeWebhookRoute } from './routes/webhookRoute.mjs';
import { makeActionRoute } from './routes/actionRoute.mjs';
import { makeCapabilityRoute } from './routes/capabilityRoute.mjs';
import { makeSessionRoute } from './routes/sessionRoute.mjs';
import { makeUiRoute } from './routes/uiRoute.mjs';
import { makeTestSendRoute } from './routes/testSendRoute.mjs';

assertConfig();

// Depolar (constructor DI — global state yok). Kalıcı credential + idempotency demo amaçlı bellek içi.
const installStore = new InstallStore();
const seenEventStore = new SeenEventStore();
// Satış sırası defteri: (tenantId, sequenceScope) → { sequence, terminal } — bayat snapshot'ı eler.
const saleSequenceStore = new SaleSequenceStore();
const sentMessageStore = new SentMessageStore();

// Route handler'lar (her endpoint kendi dosyasında). OAuth/imza/Callback işini SDK yapar; route'lar ince kalır.
const routes = {
  connect: makeConnectRoute({
    installStore,
    restomenumBase: config.restomenumBase,
    clientId: config.clientId,
    clientSecret: config.clientSecret,
  }),
  // pluginId = OAuth client_id (platformda eklentinin kimliği) → echo elemesi bununla yapılır.
  webhook: makeWebhookRoute({ installStore, seenEventStore, saleSequenceStore, restomenumBase: config.restomenumBase, pluginId: config.clientId }),
  action: makeActionRoute({ installStore }),
  capability: makeCapabilityRoute({ installStore, sentMessageStore }),
  session: makeSessionRoute({ installStore, pluginId: config.clientId }),
  ui: makeUiRoute(),
  // Tüketici tetiği (messaging.send) — TEST_SEND_TOKEN yoksa KAPALI (404).
  testSend: makeTestSendRoute({ installStore, restomenumBase: config.restomenumBase, testSendToken: config.testSendToken }),
};

createServer({ config, routes }).listen(config.port, () => {
  console.log(
    `▶ örnek eklenti http://localhost:${config.port}  ` +
      `(base: ${config.restomenumBase ?? 'kurulumun ortamından çözülür (sandbox|production)'})`,
  );
});
