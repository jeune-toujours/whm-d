<script>
  import AppHeader from './components/AppHeader.svelte';
  import AppFooter from './components/AppFooter.svelte';
  import BottomNav from './components/BottomNav.svelte';
  import { documents } from './documents.js';
  import { applyTheme } from '$lib/theme.js';
  import PaymentDialog from './components/PaymentDialog.svelte';
  import { onMount, setContext } from 'svelte';
  import Auth from '../WHM-3-Avtorizatsiya-i-Onboarding-v3.svelte';
  import Home from '../WHM-4-Moi-veshchi.svelte';
  import ActiveOrder from '../WHM-6-Active-Order (1).svelte';
  import Support from '../WHM-12-Podderzhka-klienta-v4.svelte';
  import Profile from '../WHM-13-Profil-i-Billing-v5.svelte';
  import ItemDetail from './screens/ItemDetail.svelte';
  import Subscription from './screens/Subscription.svelte';
  import InfoScreen from './screens/InfoScreen.svelte';
  import Intake from '../WHM-7-Storage-Intake (1) (2).svelte';
  import ReturnItems from '../WHM-9-Return-Items-16 (2).svelte';
  import History from '../WHM-11-Order-History (1).svelte';
  import { intakeInput, returnInput, operationKey, historyDates } from './order-adapters.js';
  import Checkout from './screens/Checkout.svelte';
  import LiveHistory from './screens/LiveHistory.svelte';
  import ProductionRequest from './screens/ProductionRequest.svelte';
  import { api, safe, download, uploadSupport } from './api.js';
  import { productImagesContext } from './product-images.js';
  import './live.css';

  const currentRoute = () => { try { return decodeURIComponent(location.hash.replace(/^#\/?/, '')) || 'home'; } catch { return 'home'; } };
  let route = $state(currentRoute()), theme = $state('bumblebee'), loading = $state(true), authenticated = $state(false), error = $state('');
  let data = $state({ units:[], orders:[], activeOrders:[], profile:{}, tariffs:[], warehouses:[], tickets:[] });
  let site = $state(null);
  const production = $derived(site?.production === true);
  let productImages = $state({});
  setContext(productImagesContext, () => productImages);
  let chosen = $state([]), supportContext = $state(null), supportType = $state(null);
  let info = $state({ title:'Информация', description:'', back:'home' });
  let documentBackRoute = '';
  let checkoutConfig = $state(null), paymentDialog = $state(null), archivedItem = $state(null), itemBackRoute = $state('home');
  const uploadedFiles = new WeakMap();
  let pendingPhone = '', refreshing = false;
  $effect(() => applyTheme(theme));
  let root = $derived(route.split('/')[0]), routeID = $derived(route.split('/')[1] || '');
  let documentPage = $derived(root === 'documents' ? documents.find(({ slug }) => slug === routeID) : undefined);
  let item = $derived(archivedItem?.id === routeID ? archivedItem : data.units.find(u => u.id === routeID));
  let order = $derived(data.orders.find(o => o.id === routeID));
  let storedCount = $derived(data.units.filter(u => ['stored','reserved','picked'].includes(u.status)).length);
  let homeDashboard = $derived({
    units: data.homeUnits || [],
    monthlyPrice: data.profile.monthlyPrice,
    nextChargeDate: data.profile.nextChargeDate,
    activeOrders: data.activeOrders.map(order => ({ ...order, stage: order.statusLabel, nextEventLabel: order.visitWindow })),
  });
  const legal = 'Это тестовая среда. Юридические документы и коммерческие правила ещё не утверждены. Оплата и доставка симулируются.';
  function navigate(path) { location.hash = `/${path}`; route = path; }
  function infoScreen(title, description, back = route) { info = { title, description, back }; navigate('info'); }
  async function openSupport(context = null, type = null) {
    if (context?.ticketID) {
      const latest = await safe(() => api('/v1/dashboard'));
      if (latest.ok === false) { error = latest.message; return; }
      data = latest;
    }
    supportContext = context; supportType = type || (context ? 'incident' : null); navigate('support');
  }
  function openOrder(o) { const id = typeof o === 'string' ? o : o.id; const value = data.orders.find(o => o.id === id); navigate(`${value && ['completed','cancelled'].includes(value.backendStatus) ? 'history' : 'order'}/${id}`); }
  function openItem(value, back='home') { archivedItem = null; itemBackRoute = back; navigate(`item/${value.id}`); }
  function openReturn(ids = []) { chosen = ids; navigate('return'); }
  function toggleTheme() { theme = theme === 'bumblebee' ? 'halloween' : 'bumblebee'; try { localStorage.setItem('whm-theme', theme); } catch {} }
  async function refresh() {
    if (refreshing) return data;
    refreshing = true;
    try { data = await api('/v1/dashboard'); if (!checkoutConfig) checkoutConfig = (await api('/v1/checkout-config')).config; authenticated = true; error = ''; return data; }
    catch (e) { if (e.status === 401) { authenticated = false; navigate('signin'); } else error = e.message || 'Нет соединения с сервером.'; throw e; }
    finally { refreshing = false; }
  }
  async function refreshHome() {
    await refresh();
    return homeDashboard;
  }
  onMount(() => {
    void safe(() => api('/v1/product-images')).then(result => { if (result.images) productImages = result.images; });
    try { const value = localStorage.getItem('whm-theme'); if (['bumblebee','halloween'].includes(value)) theme = value; } catch {}
    const routeChanged = () => {
      const next = currentRoute();
      if (next.startsWith('documents/') && root !== 'documents') documentBackRoute = route;
      route = next;
      window.scrollTo({ top: 0, behavior: 'instant' });
    };
    const themeChanged = event => { if (['bumblebee','halloween'].includes(event.detail)) { theme = event.detail; try { localStorage.setItem('whm-theme', theme); } catch {} } };
    window.addEventListener('hashchange', routeChanged); window.addEventListener('whm-theme-change', themeChanged);
    void start();
    const timer = setInterval(() => { if (authenticated && !document.hidden) void safe(refresh); }, 8000);
    return () => { clearInterval(timer); window.removeEventListener('hashchange', routeChanged); window.removeEventListener('whm-theme-change', themeChanged); };
  });
  async function start() {
    loading = true;
    const [configuration, me] = await Promise.all([safe(() => api('/v1/site-settings')), safe(() => api('/me'))]);
    if (configuration.ok === false) { error = configuration.message; loading = false; return; }
    site = configuration.settings;
    error = '';
    if (me.ok !== false) { authenticated = true; await safe(refresh); if (root === 'signin') navigate('home'); }
    else if (me.code === 'UNAUTHENTICATED') { if (root !== 'documents') navigate('signin'); }
    else error = me.message;
    loading = false;
  }
  async function saveProfile(payload) { return safe(async () => { const r = await api('/v1/profile', payload, 'PATCH'); await refresh(); return r; }); }
  async function verified(code, phone) { return safe(async () => { const r = await api('/auth/verify-otp', { phone, code }); authenticated = true; await refresh(); return r; }); }
  async function authComplete() { const r = await safe(refresh); if (r.ok !== false) navigate('home'); }
  async function quoteWizard(kind, value) { return safe(() => api(kind === 'intake' ? '/v1/intake/quote' : '/v1/returns/quote', kind === 'intake' ? intakeInput(value) : returnInput(value))); }
  async function simulateCheckout(kind, input, quoteHash, key) {
    const checkout = await api('/v1/checkouts', { kind, input, quoteHash }, 'POST', key);
    const result = await new Promise(resolve => { paymentDialog = { id: checkout.payment.id, resolve, status: checkout.payment.status }; });
    if (!result.ok) return result;
    return { ok: true, order: (await api(`/v1/orders/${result.payment.orderID}`)).order };
  }
  async function createWizard(kind, value) {
    return safe(async () => {
      const input = kind === 'intake' ? intakeInput(value) : returnInput(value), key = await operationKey(value.operationKey, input);
      const result = await quoteWizard(kind, value); if (result.ok === false) return result;
      if (value.quoteHash && value.quoteHash !== result.quote.hash) return { ok:false, message:'Стоимость или состав изменились. Вернитесь к проверке заявки.' };
      const placement = result.quote.amount > 0
        ? await simulateCheckout(kind, input, result.quote.hash, key)
        : await api(kind === 'intake' ? '/v1/intake' : '/v1/returns', { ...input,quoteHash:result.quote.hash }, 'POST',key);
      if (placement.ok === false) return placement;
      const { order } = placement;
      await refresh(); return { ok:true, orderId:order.id, orderNumber:order.number };
    });
  }
  async function finishPayment(payment, leave) {
    if (!paymentDialog) return;
    paymentDialog.status = payment.status;
    if (leave) { const resolve=paymentDialog.resolve; paymentDialog=null; resolve({ ok:true,payment }); }
  }
  async function cancelPayment() {
    if (!paymentDialog) return;
    const value=paymentDialog;
    if (value.status === 'paid') { const r=await api(`/v1/payments/${value.id}`); paymentDialog=null; value.resolve({ ok:true,payment:r.payment }); return; }
    await safe(() => api(`/v1/payments/${value.id}/simulate`,{ result:'failed' })); paymentDialog=null; value.resolve({ ok:false,message:'Оплата отменена. Данные заявки сохранены.' });
  }
  async function loadHistory(params) { const query=new URLSearchParams(Object.entries(params).filter(([,v])=>v!==null&&v!==undefined).map(([k,v])=>[k,String(v)])); const r=await api('/v1/history?'+query); return { ...r,orders:r.orders.map(historyDates) }; }
  async function historyDetail(id) { return historyDates((await api(`/v1/history/${id}`)).order); }
  async function payOrder(o) { const r = await safe(() => api('/v1/payments', { orderID:o.id })); if (r.ok === false) error = r.message; else navigate(`checkout/${r.payment.id}`); }
  async function pauseSubscription() { return safe(async () => { const r = await api('/v1/subscription/pause', {}); await refresh(); return r; }); }
  async function logout() { const r = await safe(() => api('/auth/logout', {})); if (r.ok === false) error = r.message; else { authenticated = false; data = { units:[], orders:[], activeOrders:[], profile:{}, tariffs:[], warehouses:[], tickets:[] }; navigate('signin'); } }
  async function loadOrder() { const r = await api(`/v1/orders/${routeID}`); data.orders = data.orders.map(o => o.id === r.order.id ? r.order : o); return displayedOrder(r.order); }
  async function sendProductionRequest(kind, path, input, key, amount) {
    return safe(async () => {
      const operation = await operationKey(key, input);
      const { quoteHash, ...details } = input;
      const result = site.publicAlpha && amount > 0
        ? await simulateCheckout(kind, details, quoteHash, operation)
        : await api(path, input, 'POST', operation);
      if (result.ok === false) return result;
      if (!data.orders.some(order => order.id === result.order.id)) data.orders = [result.order, ...data.orders];
      await safe(refresh);
      return result;
    });
  }
  async function suggestAddress(query, signal) {
    const result = await api('/v1/address-suggestions', { query }, 'POST', undefined, signal);
    return result.addresses;
  }
  function displayedOrder(value) {
    return { ...value,id:value.number,apiID:value.id };
  }
  function contextOptions() { return [...data.units.map(u=>({unitId:u.id,orderId:`item:${u.id}`,title:u.title,caption:u.internalID})),...data.orders.map(o=>({orderId:o.id,title:o.number,caption:'Заказ'}))]; }
  async function submitTicket(type, payload) { return safe(async () => { const attachments = []; for (const a of payload.attachments || []) { if (a.file) { let id=uploadedFiles.get(a.file); if (!id) { id=await uploadSupport(a.file,type); uploadedFiles.set(a.file,id); } attachments.push(id); } } const { operationKey:key, ...fields }=payload; const r = await api('/v1/support', { ...fields,attachments,type,appVersion:import.meta.env.VITE_SOURCE_COMMIT || 'staging',platform:navigator.userAgent },'POST',await operationKey(key || crypto.randomUUID(),{...fields,attachments,type})); await refresh(); return r; }); }
</script>

<div class="client-layout">
{#if site?.privatePilot}<div class:dark={theme === 'halloween'} class="live-banner" role="region" aria-label="Закрытая проверка"><span>Закрытая проверка · Онлайн-оплата отключена</span></div>{/if}
{#if site?.publicAlpha}<div class:dark={theme === 'halloween'} class="live-banner" role="region" aria-label="Открытая альфа"><span>Открытая альфа · Виртуальный склад и тестовая оплата</span></div>{/if}
{#if site && !production}<div class:dark={theme === 'halloween'} class="live-banner" role="region" aria-label="Тестовая среда"><span>Тестовый контур · Оплата и логистика симулируются</span></div>{/if}
{#if paymentDialog}<PaymentDialog><Checkout id={paymentDialog.id} initialTheme={theme} embedded={true} onBack={cancelPayment} onComplete={finishPayment}/></PaymentDialog>{/if}
{#if error}<div class="connection-error" role="alert">{error}<button onclick={() => void (site ? safe(refresh) : start())}>Повторить</button></div>{/if}
{#if loading}<div class:dark={theme === 'halloween'} class="live-page"><AppHeader {theme} homeHref="" /><main class="live-shell"><p role="status">Подключаемся к WHM…</p></main></div>
{:else if site}
  {#key root === 'history' ? 'history' : route}
    {#if documentPage}<InfoScreen initialTheme={theme} homeHref={authenticated ? '#/home' : '#/signin'} live={true} {production} title={documentPage.title} documentURL={site.documents[documentPage.slug]} description="Документ готовится к публикации." onBack={() => navigate(documentBackRoute || (authenticated ? 'home' : 'signin'))} />
    {:else if root === 'info'}<InfoScreen initialTheme={theme} homeHref={authenticated ? '#/home' : '#/signin'} live={true} {production} title={info.title} description={info.description} onBack={() => navigate(info.back)} />
    {:else if !authenticated || root === 'signin'}<Auth initialTheme={theme} otpLength={6} simulation={!production} accountAvailable={!production || site.privatePilot || site.documentsReady} privacyURL={site.documents['privacy-policy']} onCheckSession={() => ({ active:authenticated, biometricEnabled:false })} onRequestOtp={phone => safe(() => api('/auth/request-otp', { phone }))} onVerifyOtp={verified} onSaveProfile={saveProfile} onComplete={authComplete} />
    {:else if production && checkoutConfig && (root === 'intake' || root === 'return')}
      {@const path = root === 'intake' ? '/v1/intake' : '/v1/returns'}
      <ProductionRequest kind={root} {theme} catalog={data.tariffs.filter(t => t.kind === 'storage')} units={data.units} selectedIDs={chosen}
        warehouses={checkoutConfig.warehouses} phone={data.profile.phone} documents={site.documents} privatePilot={site.privatePilot} publicAlpha={site.publicAlpha}
        suggestAddress={checkoutConfig.addressSuggestions ? suggestAddress : undefined}
        onQuote={input => safe(() => api(path + '/quote', input))} onSend={(input,key,amount) => sendProductionRequest(root,path,input,key,amount)}
        onBack={() => navigate('home')} onSupport={() => openSupport()} onOpen={openOrder} />
    {:else if production && ['checkout','payments','subscription'].includes(root)}
      <InfoScreen initialTheme={theme} live={true} {production} title="Онлайн-оплата недоступна" description="Условия оплаты согласует сотрудник." onBack={() => navigate('profile')} />
    {:else if root === 'home'}<Home initialTheme={theme} userName={data.profile.firstName} liveDashboard={homeDashboard} onLoadDashboard={refreshHome} onOpenItem={u => openItem(u)} onGoToHandover={() => navigate('intake')} onGoToReturn={() => openReturn()} onQuickReturn={u => openReturn([u.id])} onOpenActiveOrder={openOrder} onOpenActiveOrdersList={() => navigate('orders')} onOpenHistory={() => navigate('history')} onOpenProfile={() => navigate('profile')} onOpenSupport={() => openSupport()} />
    {:else if root === 'intake' && checkoutConfig}<Intake live={true} config={checkoutConfig} suggestAddress={checkoutConfig.addressSuggestions ? suggestAddress : undefined} catalog={data.tariffs.filter(t=>t.kind==='storage')} initialTheme={theme} insuranceRate={checkoutConfig.insuranceRate} insuranceMinPremium={checkoutConfig.insuranceMinPremium} customerName={data.profile.firstName} savedAddress="" savedPhone={data.profile.phone} draftKey={`whm-intake:${data.userID}`} demoMode={false} startAtService={true} onCalculateOrder={v=>quoteWizard('intake',v)} onCreateOrder={v=>createWizard('intake',v)} onNavigateOrder={v=>openOrder(v.orderId)} onNavigateHome={()=>navigate('home')} onOversizeRequest={v=>submitTicket('incident',{ operationKey:crypto.randomUUID(),description:'Индивидуальный расчёт негабарита: '+v.description,attachments:v.file?[{file:v.file}]:[] })} onOpenTerms={()=>infoScreen('Условия хранения',legal,'intake')}/>
    {:else if root === 'return' && checkoutConfig}<ReturnItems live={true} config={checkoutConfig} suggestAddress={checkoutConfig.addressSuggestions ? suggestAddress : undefined} storageUnits={data.units.filter(u=>['stored','reserved','picked'].includes(u.status))} initialSelectedIds={chosen} initialTheme={theme} savedAddress="" savedPhone={data.profile.phone} currentMonthlyPrice={data.profile.monthlyPrice} draftKey={`whm-return:${data.userID}`} onCalculateReturn={async v=>{const r=await quoteWizard('return',v);return r.ok===false?r:{...r,deliveryPrice:r.quote.deliveryPrice};}} onCreateReturn={v=>createWizard('return',v)} onSupport={openSupport} onNavigateToOrder={v=>openOrder(v.orderId)} onNavigateHome={()=>navigate('home')} onExit={()=>navigate('home')}/>
    {:else if root === 'checkout'}<Checkout id={routeID} initialTheme={theme} onBack={() => navigate('payments')} onComplete={async (payment, leave) => { await safe(refresh); if (leave) navigate(payment.orderID ? `order/${payment.orderID}` : 'subscription'); }} />
    {:else if root === 'item'}{#if item}<ItemDetail {item} onLoadProblems={id => api(`/v1/items/${id}/problems`)} initialTheme={theme} live={true} onBack={() => navigate(itemBackRoute)} onReturn={u => openReturn([u.id])} onSupport={openSupport} onOpenDocument={() => infoScreen('Материалы вещи', 'Фото, опись и история доступны в карточке. Юридический шаблон акта ещё не утверждён.')} />{:else}<InfoScreen initialTheme={theme} live={true} image="error-401" title="Вещь не найдена" description="Эта вещь недоступна вашему аккаунту." onBack={() => navigate('home')}/>{/if}
    {:else if root === 'order'}{#if order}
      <ActiveOrder live={true} initialTheme={theme} order={displayedOrder(order)} autoRefreshMs={8000} onRefresh={loadOrder} onCancel={() => safe(async () => { const r = await api(`/v1/orders/${order.id}/cancel`, {}); await refresh(); return r; })} onBack={() => navigate('home')} onHome={() => navigate('home')} onItemOpen={u=>openItem(u,`order/${order.id}`)} onOpenHistory={() => navigate('history')} onSupport={() => openSupport({ orderId:order.id }, 'incident')} onContactCourier={() => production ? openSupport({ orderId:order.id }, 'incident') : infoScreen('Курьер', 'Курьер не назначен. Это тестовая логистическая заявка.')} />
    {:else}<InfoScreen initialTheme={theme} live={true} title="Заказ недоступен" description="Откройте историю и выберите заказ." onBack={() => navigate('history')} />{/if}
    {:else if root === 'history' || root === 'payments'}<History onOpenProfile={()=>navigate('profile')} live={true} activeOrder={data.activeOrders[0] || null} initialTheme={theme} financialView={!production && (root === 'payments' || routeID === 'payments')} onLoadPayments={v=>api('/v1/payments?'+new URLSearchParams(v))} onPaymentReceipt={p=>download(`/v1/payments/${p.id}/receipt`)} onPaymentRetry={p=>navigate(`checkout/${p.id}`)} onShowOrders={()=>navigate('history')} initialOrderId={root === 'payments' || routeID === 'payments' ? '' : routeID} viewKey={`whm-history:${data.userID}`} onLoadPage={loadHistory} onLoadDetail={historyDetail} onSelectOrder={id=>navigate(id?`history/${id}`:'history')} onBack={()=>navigate('profile')} onOpenActiveOrder={openOrder} onOpenItem={(value,context)=>{ archivedItem={...value,status:value.currentStatus,contents:typeof value.contents==='string'?value.contents.split('\n'):value.contents||[],media:data.units.find(i=>i.id===value.id)?.media||[]};itemBackRoute=`history/${context.order.id}`;navigate(`item/${value.id}`); }} onOpenReceipt={o=>download(`/v1/payments/${o.financial.paymentID}/receipt`)} onOpenSupport={openSupport} onOpenRelatedOrder={id=>navigate(`history/${id}`)}/>
    {:else if root === 'orders'}<LiveHistory orders={data.activeOrders} activeOnly={true} initialTheme={theme} onBack={()=>navigate('home')} onOpen={openOrder}/>
    {:else if root === 'support'}<Support initialTheme={theme} initialType={route === 'support' ? supportType : null} initialContext={route === 'support' ? supportContext : null} loadQuestions={async () => (await api('/v1/faq')).questions} live={true} onLoadContextOptions={contextOptions} onSubmitIncident={payload => submitTicket('incident',payload)} onSubmitTechnical={payload => submitTicket('technical',payload)} onLoadTickets={() => data.tickets} onReplyTicket={(id,text,key) => safe(async () => { const r = await api(`/v1/support/${id}/reply`, { text }, 'POST',key); await refresh(); return r; })} liveTickets={data.tickets} onOpenRelatedItem={id=>openItem({id},'support')} onOpenRelatedOrder={ticket => openOrder(ticket.relatedOrderId)} onGoHome={() => navigate('home')} />
    {:else if root === 'profile'}<Profile initialTheme={theme} otpLength={6} simulation={!production} {production} onLoadProfile={() => ({ ...data.profile,recentPayments:data.profile.recentPayments.slice(0,3) })} onSaveProfile={saveProfile} onRequestPhoneChange={phone => { pendingPhone = phone; return safe(() => api('/v1/profile/phone/request',{phone})); }} onConfirmPhoneChange={code => safe(async () => { const r = await api('/v1/profile/phone/confirm',{phone:pendingPhone,code}); await refresh(); return r; })} onChangePaymentMethod={() => safe(async () => { const r = await api('/v1/payment-method/simulate',{}); await refresh(); return r; })} onPauseSubscription={pauseSubscription} onOpenSubscription={() => navigate('subscription')} onOpenAllPayments={() => navigate('history/payments')} onOpenReceipt={p => download(`/v1/payments/${p.id}/receipt`)} onOpenSupport={() => openSupport()} onOpenTerms={() => production ? navigate('documents/service-agreement') : infoScreen('Публичная оферта',legal)} onOpenPrivacy={() => production ? navigate('documents/privacy-policy') : infoScreen('Политика конфиденциальности',legal)} onGoToReturn={() => openReturn()} onLogout={logout} onDeleteAccount={() => safe(async () => { const r = await api('/v1/profile/deactivate',{}); await logout(); return r; })} />
    {:else if root === 'subscription'}<Subscription profile={data.profile} simulation={true} unitCount={storedCount} hasActiveOrder={data.activeOrders.length > 0} initialTheme={theme} onBack={() => navigate('profile')} onPause={pauseSubscription} onOpenPayments={() => navigate('history/payments')} />
    {:else}<InfoScreen initialTheme={theme} live={true} image="error-404" title="Экран не найден" description="Вернитесь на главную страницу." onBack={() => navigate('home')} />{/if}
  {/key}
{#if !['intake', 'return', 'checkout'].includes(root)}
  <AppFooter {production} publishedDocuments={site.documents} />
  {#if authenticated && root !== 'signin'}<BottomNav current={root} />{/if}
{/if}
{/if}
</div>
<style>
  .live-banner { display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:8px; padding:10px 24px; background:#f2e7ad; color:#383424; font-size:var(--type-meta); }
  .live-banner.dark { background:#343024; color:#e9e3cb; }
  .connection-error { display:flex; align-items:center; justify-content:center; gap:16px; padding:14px; background:#fff0e8; color:#742f18; font-size:var(--type-caption); }
</style>
